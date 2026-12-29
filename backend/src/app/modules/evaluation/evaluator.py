import contextlib
import logging

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.modules.evaluation.models import Execution, JobStatus, Verdict
from app.modules.evaluation.repository import EvaluationRepository
from app.modules.evaluation.runner import CodeRunner, RunnerUnavailable
from app.modules.evaluation.verdicts import case_verdict, global_verdict
from app.modules.test_case.repository import TestCaseRepository

logger = logging.getLogger(__name__)

MAX_STORED_OUTPUT = 64 * 1024
_DONE = {JobStatus.FINISHED, JobStatus.FAILED}


def _storable(text: str) -> str:
    return text[:MAX_STORED_OUTPUT].replace("\x00", "\ufffd")


async def _mark_failed(sessions: async_sessionmaker[AsyncSession], job_id: int) -> None:
    async with sessions() as db:
        failed = await EvaluationRepository(db).get_job(job_id)
        if failed is not None and failed.status not in _DONE:
            failed.status = JobStatus.FAILED
            await db.commit()


async def evaluate_job(
    sessions: async_sessionmaker[AsyncSession], runner: CodeRunner, job_id: int
) -> None:
    async with sessions() as db:
        job = await EvaluationRepository(db).get_job(job_id)
        if job is None or job.status in _DONE:
            return
        cases = await TestCaseRepository(db).list(job.reference_solution.activity_id)
        job.status = JobStatus.RUNNING
        await db.commit()

    aborted = False

    async def _is_stale() -> bool:
        nonlocal aborted
        async with sessions() as db:
            status = await EvaluationRepository(db).get_job_status(job_id)
            if status is None or status in _DONE:
                aborted = True
                return True
            return False

    try:
        if not cases:
            raise RunnerUnavailable("the activity has no test cases left")
        report = await runner.run(
            job.language,
            job.reference_solution.source,
            [case.input for case in cases],
            job.time_limit_seconds,
            job.memory_limit_mb,
            should_stop=_is_stale,
        )
    except Exception as e:
        await _mark_failed(sessions, job_id)
        if not isinstance(e, RunnerUnavailable):
            raise
        logger.exception("Technical failure in evaluation job %s", job_id)
        return

    if aborted:
        return

    try:
        async with sessions() as db:
            evaluations = EvaluationRepository(db)
            job = await evaluations.get_job(job_id)
            if job is None or job.status in _DONE:
                return
            job.status = JobStatus.FINISHED
            if report.compile_error is not None:
                job.verdict = Verdict.COMPILE_ERROR
                job.compile_output = _storable(report.compile_error)
            else:
                existing = await evaluations.existing_cases([case.id for case in cases])
                executions = [
                    Execution(
                        job_id=job_id,
                        test_case_id=case.id if case.id in existing else None,
                        position=position,
                        verdict=case_verdict(run, case.expected_output),
                        output=_storable(run.output),
                        time_ms=run.time_ms,
                        memory_kb=run.memory_kb,
                    )
                    for position, (case, run) in enumerate(
                        zip(cases, report.runs, strict=True), start=1
                    )
                ]
                db.add_all(executions)
                job.verdict = global_verdict([execution.verdict for execution in executions])
            await db.commit()
    except Exception:
        with contextlib.suppress(Exception):
            await _mark_failed(sessions, job_id)
        raise
