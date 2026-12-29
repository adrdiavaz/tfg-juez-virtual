from collections.abc import Awaitable, Callable, Mapping, Sequence
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.db.database import DATABASE_URL
from app.modules.activity.models import Activity, ActivityMode, ProgrammingLanguage
from app.modules.evaluation.evaluator import MAX_STORED_OUTPUT, evaluate_job
from app.modules.evaluation.models import EvaluationJob, Execution, JobStatus, ReferenceSolution
from app.modules.evaluation.runner import CaseRun, Outcome, RunnerUnavailable, RunReport
from app.modules.user.models import Role, User
from tests.conftest import MakeActivity, MakeUser, login


def code(response: Response) -> str:
    return response.json()["detail"]["code"]


def url(activity: Activity) -> str:
    return f"/activities/{activity.id}/reference-solution"


def cases_url(activity: Activity, suffix: str = "") -> str:
    return f"/activities/{activity.id}/test-cases{suffix}"


async def add_cases(client: AsyncClient, activity: Activity, *outputs: str) -> list[int]:
    body = {"cases": [{"input": f"in{o}", "expected_output": o} for o in outputs]}
    return [c["id"] for c in (await client.post(cases_url(activity), json=body)).json()]


async def validate(
    client: AsyncClient,
    activity: Activity,
    content: bytes = b"print(1)",
    name: str = "referencia.py",
) -> Response:
    return await client.put(url(activity), files={"file": (name, content)})


class FakeRunner:
    def __init__(self, report: RunReport | Exception) -> None:
        self.report = report
        self.calls: list[tuple[ProgrammingLanguage, str, list[str], int, int]] = []

    async def run(
        self,
        language: ProgrammingLanguage,
        source: str,
        inputs: Sequence[str],
        time_limit_seconds: int,
        memory_limit_mb: int,
        *,
        should_stop: Callable[[], Awaitable[bool]] | None = None,
    ) -> RunReport:
        self.calls.append((language, source, list(inputs), time_limit_seconds, memory_limit_mb))
        if should_stop is not None and await should_stop():
            return RunReport(compile_error=None, runs=[])
        if isinstance(self.report, Exception):
            raise self.report
        return self.report


def ran(output: str, outcome: Outcome = Outcome.OK) -> CaseRun:
    return CaseRun(outcome=outcome, output=output, time_ms=12, memory_kb=34)


def report(*runs: CaseRun) -> RunReport:
    return RunReport(compile_error=None, runs=list(runs))


async def job_id(db: AsyncSession, activity: Activity) -> int:
    found = await db.scalar(
        select(EvaluationJob.id)
        .join(ReferenceSolution)
        .where(ReferenceSolution.activity_id == activity.id)
    )
    assert found is not None
    return found


async def executions(db: AsyncSession, activity: Activity) -> Sequence[Execution]:
    # The tests share the development database, which may hold other results
    return (
        await db.scalars(
            select(Execution)
            .where(Execution.job_id == await job_id(db, activity))
            .order_by(Execution.position)
        )
    ).all()


def forget_results(db: AsyncSession) -> None:
    """Makes the next request read what the worker wrote, as a new session would."""
    for loaded in list(db.identity_map.values()):
        if isinstance(loaded, ReferenceSolution | EvaluationJob | Execution):
            db.expire(loaded)


async def evaluate(db: AsyncSession, activity: Activity, runner: FakeRunner) -> None:
    """What the worker does with the queued job, inside the transaction of the test."""
    sessions = async_sessionmaker(
        bind=db.bind, expire_on_commit=False, join_transaction_mode="create_savepoint"
    )
    await evaluate_job(sessions, runner, await job_id(db, activity))
    forget_results(db)


async def test_solution_is_queued_and_evaluated_case_by_case(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher, time_limit_seconds=3, memory_limit_mb=128)
    ids = await add_cases(client, activity, "1", "2", "3")
    assert (await client.get(url(activity))).json() is None

    queued = await validate(client, activity)
    expected: dict[str, object] = {
        "filename": "referencia.py",
        "outdated": False,
        "status": "queued",
        "verdict": None,
        "compile_output": None,
        "executions": [],
    }
    assert (queued.status_code, queued.json()) == (202, expected)
    assert (await client.get(url(activity))).json() == expected

    runner = FakeRunner(report(ran("1\n"), ran("", Outcome.TIME_LIMIT), ran("x")))
    await evaluate(db, activity, runner)

    assert runner.calls == [(ProgrammingLanguage.PYTHON, "print(1)", ["in1", "in2", "in3"], 3, 128)]
    result = (await client.get(url(activity))).json()
    assert (result["status"], result["verdict"]) == ("finished", "time_limit_exceeded")
    assert result["executions"] == [
        {"position": 1, "verdict": "accepted", "time_ms": 12, "memory_kb": 34},
        {"position": 2, "verdict": "time_limit_exceeded", "time_ms": 12, "memory_kb": 34},
        {"position": 3, "verdict": "wrong_answer", "time_ms": 12, "memory_kb": 34},
    ]
    stored = await executions(db, activity)
    assert [(e.test_case_id, e.output) for e in stored] == [
        (ids[0], "1\n"),
        (ids[1], ""),
        (ids[2], "x"),
    ]


async def test_the_job_is_queued_in_the_same_transaction(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)
    queued = text(
        "SELECT count(*) FROM procrastinate_jobs"
        " WHERE task_name = 'evaluate' AND (args->>'job_id')::int = :id"
    )
    params = {"id": await job_id(db, activity)}

    assert await db.scalar(queued, params) == 1
    # Another connection sees neither the solution nor its job until the commit
    engine = create_async_engine(DATABASE_URL, poolclass=NullPool)
    async with engine.connect() as other:
        assert await other.scalar(queued, params) == 0


async def test_compile_error_keeps_the_message(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)

    await evaluate(db, activity, FakeRunner(RunReport(compile_error="line 1\x00", runs=[])))

    result = (await client.get(url(activity))).json()
    assert (result["status"], result["verdict"]) == ("finished", "compile_error")
    assert result["compile_output"] == "line 1\ufffd"
    assert result["executions"] == []


async def test_a_technical_failure_has_no_verdict_and_can_be_validated_again(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)

    await evaluate(db, activity, FakeRunner(RunnerUnavailable("down")))
    result = (await client.get(url(activity))).json()
    assert (result["status"], result["verdict"], result["executions"]) == ("failed", None, [])

    await validate(client, activity)
    await evaluate(db, activity, FakeRunner(report(ran("1"))))
    assert (await client.get(url(activity))).json()["verdict"] == "accepted"


async def test_an_unexpected_error_is_a_technical_failure_too(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)

    with pytest.raises(KeyError):
        await evaluate(db, activity, FakeRunner(KeyError("bug")))

    forget_results(db)
    assert (await client.get(url(activity))).json()["status"] == "failed"


async def test_a_job_interrupted_halfway_is_evaluated_again_only_once(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)
    job = await db.get(EvaluationJob, await job_id(db, activity))
    assert job is not None
    # What a worker that was killed leaves behind
    job.status = JobStatus.RUNNING
    await db.flush()

    await evaluate(db, activity, FakeRunner(report(ran("1"))))
    repeated = FakeRunner(report(ran("other")))
    await evaluate(db, activity, repeated)

    assert repeated.calls == []
    assert (await client.get(url(activity))).json()["verdict"] == "accepted"
    assert len(await executions(db, activity)) == 1


async def test_a_replaced_solution_is_not_evaluated(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)
    old_job = await job_id(db, activity)

    await validate(client, activity, b"print(2)", "otra.py")
    runner = FakeRunner(report(ran("1")))
    sessions = async_sessionmaker(bind=db.bind, join_transaction_mode="create_savepoint")
    await evaluate_job(sessions, runner, old_job)

    assert runner.calls == []
    result = (await client.get(url(activity))).json()
    assert (result["filename"], result["status"]) == ("otra.py", "queued")


async def test_long_and_binary_outputs_are_stored_trimmed(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)

    await evaluate(db, activity, FakeRunner(report(ran("\x00" + "a" * MAX_STORED_OUTPUT))))

    [execution] = await executions(db, activity)
    output = execution.output
    assert (len(output), output[:2]) == (MAX_STORED_OUTPUT, "\ufffda")


async def test_changing_what_was_validated_makes_the_result_outdated(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    case_id, extra_id = await add_cases(client, activity, "1", "2")

    async def outdated() -> bool:
        forget_results(db)
        return (await client.get(url(activity))).json()["outdated"]

    async def patch(path: str, body: Mapping[str, object]) -> None:
        assert (await client.patch(path, json=body)).status_code == 200

    case, own = cases_url(activity, f"/{case_id}"), f"/activities/{activity.id}"

    await validate(client, activity)
    await patch(case, {"is_public": True})
    await patch(case, {"input": "in1", "expected_output": "1", "is_public": False})
    await patch(own, {"title": "otro título"})
    assert not await outdated()

    for path, body in (
        (case, {"expected_output": "9"}),
        (case, {"input": "9"}),
        (own, {"language": "c"}),
        (own, {"language": "python"}),
        (own, {"time_limit_seconds": 9}),
        (own, {"memory_limit_mb": 99}),
    ):
        await patch(path, body)
        assert await outdated(), body
        name = "a.c" if body.get("language") == "c" else "a.py"
        assert (await validate(client, activity, name=name)).status_code == 202
        assert not await outdated()

    await client.delete(cases_url(activity, f"/{extra_id}"))
    assert await outdated()
    await validate(client, activity)
    await add_cases(client, activity, "3")
    assert await outdated()


async def test_a_case_deleted_later_keeps_its_result(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    case_id, _ = await add_cases(client, activity, "1", "2")
    await validate(client, activity)
    await evaluate(db, activity, FakeRunner(report(ran("1"), ran("2"))))

    await client.delete(cases_url(activity, f"/{case_id}"))

    forget_results(db)
    result = (await client.get(url(activity))).json()
    assert [e["position"] for e in result["executions"]] == [1, 2]
    assert result["outdated"]


async def test_without_cases_there_is_nothing_to_validate(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    response = await validate(client, await make_activity(teacher))

    assert (response.status_code, code(response)) == (409, "no_test_cases")


@pytest.mark.parametrize(
    ("name", "content", "expected"),
    [
        ("referencia.java", b"x", "wrong_extension"),
        ("referencia", b"x", "wrong_extension"),
        ("referencia.py", b"\xff\xfe", "source_not_utf8"),
        ("referencia.py", b"a\x00", "source_not_utf8"),
        ("referencia.py", b" \n", "source_empty"),
        ("referencia.py", b"a" * (256 * 1024 + 1), "source_too_large"),
    ],
)
async def test_invalid_files_are_rejected(
    client: AsyncClient,
    teacher: User,
    make_activity: MakeActivity,
    name: str,
    content: bytes,
    expected: str,
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")

    response = await validate(client, activity, content, name)

    assert (response.status_code, code(response)) == (400, expected)
    assert (await client.get(url(activity))).json() is None


async def test_locked_activities_show_the_result_but_reject_another_solution(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    submitted, retired = await make_activity(teacher), await make_activity(teacher)
    for activity in (submitted, retired):
        await add_cases(client, activity, "1")
        await validate(client, activity)
    submitted.submission_count = 1
    retired.retired_at = datetime.now(UTC)

    for activity, expected in (
        (submitted, "activity_has_submissions"),
        (retired, "activity_retired"),
    ):
        response = await validate(client, activity)
        assert (response.status_code, code(response)) == (409, expected)
        assert (await client.get(url(activity))).json()["filename"] == "referencia.py"


async def test_an_open_exam_can_still_be_validated(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    now = datetime.now(UTC)
    exam = await make_activity(
        teacher,
        mode=ActivityMode.EXAM,
        opens_at=now + timedelta(hours=1),
        closes_at=now + timedelta(hours=2),
    )
    await add_cases(client, exam, "1")
    exam.opens_at = now - timedelta(hours=1)

    assert (await validate(client, exam)).status_code == 202


async def test_only_teachers_of_the_activity_use_the_reference_solution(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    owner = await make_user(role=Role.TEACHER)
    shared = await make_activity(owner, collaborators=[teacher])
    foreign = await make_activity(owner)
    await add_cases(client, shared, "1")

    assert (await validate(client, shared)).status_code == 202
    for response in (await validate(client, foreign), await client.get(url(foreign))):
        assert (response.status_code, code(response)) == (404, "activity_not_found")

    await login(client, await make_user(role=Role.STUDENT))
    for response in (await validate(client, shared), await client.get(url(shared))):
        assert response.status_code == 403
        assert "referencia" not in response.text


async def test_a_reference_solution_is_not_a_submission(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)

    detail = (await client.get(f"/activities/{activity.id}")).json()

    assert detail["submission_count"] == 0
    assert (await add_cases(client, activity, "2")) != []


async def test_persistence_error_marks_job_as_failed(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1", "2")
    await validate(client, activity)

    # Mismatched number of runs fails in zip(..., strict=True) during persistence
    with pytest.raises(ValueError):
        await evaluate(db, activity, FakeRunner(report(ran("1"))))

    forget_results(db)
    assert (await client.get(url(activity))).json()["status"] == "failed"


async def test_windows_path_in_filename_is_stripped(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")

    queued = await validate(client, activity, name=r"C:\tmp\referencia.py")

    assert queued.status_code == 202
    assert queued.json()["filename"] == "referencia.py"


async def test_replaced_job_aborts_when_detected_during_run(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add_cases(client, activity, "1")
    await validate(client, activity)
    old_job = await job_id(db, activity)
    await validate(client, activity, b"print(2)", "nueva.py")

    sessions = async_sessionmaker(
        bind=db.bind, expire_on_commit=False, join_transaction_mode="create_savepoint"
    )
    await evaluate_job(sessions, FakeRunner(report(ran("1"))), old_job)

    forget_results(db)
    result = (await client.get(url(activity))).json()
    assert (result["filename"], result["status"], result["executions"]) == (
        "nueva.py",
        "queued",
        [],
    )
