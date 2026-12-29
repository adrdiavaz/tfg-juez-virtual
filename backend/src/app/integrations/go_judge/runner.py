import contextlib
from collections.abc import AsyncGenerator, Awaitable, Callable, Sequence
from contextlib import asynccontextmanager

from app.core.config import settings
from app.integrations.go_judge.client import GoJudgeClient, create_http_client
from app.integrations.go_judge.dto.request import Cmd, Collector, MemoryFile, PreparedFile
from app.integrations.go_judge.dto.result import Result, Status
from app.integrations.go_judge.languages import LANGUAGES, LanguageSpec
from app.modules.activity.models import ProgrammingLanguage
from app.modules.evaluation.runner import CaseRun, CodeRunner, Outcome, RunnerUnavailable, RunReport

_NS_PER_MS = 1_000_000
_NS_PER_SECOND = 1_000_000_000
_MIB = 1024 * 1024
_ENV = ["PATH=/usr/bin:/bin", "LANG=C.UTF-8"]
OUTPUT_MAX = _MIB + 64 * 1024
_COMPILE_SECONDS = 10
_COMPILE_MEMORY = 1024 * _MIB
_COMPILE_PROC_LIMIT = 64

_OUTCOMES = {
    Status.ACCEPTED: Outcome.OK,
    Status.TIME_LIMIT_EXCEEDED: Outcome.TIME_LIMIT,
    Status.MEMORY_LIMIT_EXCEEDED: Outcome.MEMORY_LIMIT,
    Status.OUTPUT_LIMIT_EXCEEDED: Outcome.OUTPUT_LIMIT,
    Status.NONZERO_EXIT_STATUS: Outcome.RUNTIME_ERROR,
    Status.SIGNALLED: Outcome.RUNTIME_ERROR,
    Status.DANGEROUS_SYSCALL: Outcome.RUNTIME_ERROR,
}


def _streams(stdin: str) -> list[MemoryFile | Collector]:
    return [
        MemoryFile(content=stdin),
        Collector(name="stdout", max=OUTPUT_MAX),
        Collector(name="stderr", max=OUTPUT_MAX),
    ]


def _outcome(result: Result) -> Outcome:
    outcome = _OUTCOMES.get(result.status)
    if outcome is None:
        raise RunnerUnavailable(f"go-judge returned {result.status}: {result.error}")
    return outcome


class GoJudgeRunner:
    def __init__(self, client: GoJudgeClient) -> None:
        self.client = client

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
        spec = LANGUAGES[language]
        compiled = await self._compile(spec, source)
        artifact_id = (compiled.file_ids or {}).get(spec.artifact)
        try:
            if _outcome(compiled) is not Outcome.OK:
                files = compiled.files or {}
                message = (files.get("stderr", "") + files.get("stdout", "")).strip()
                return RunReport(compile_error=message or compiled.status, runs=[])
            if artifact_id is None:
                raise RunnerUnavailable("go-judge did not return the compiled artifact")
            runs: list[CaseRun] = []
            for stdin in inputs:
                if should_stop is not None and await should_stop():
                    return RunReport(compile_error=None, runs=[])
                runs.append(
                    await self._run_case(
                        spec, artifact_id, stdin, time_limit_seconds, memory_limit_mb
                    )
                )
            return RunReport(compile_error=None, runs=runs)
        finally:
            if artifact_id is not None:
                with contextlib.suppress(RunnerUnavailable):
                    await self.client.delete_file(artifact_id)

    async def _compile(self, spec: LanguageSpec, source: str) -> Result:
        return await self.client.run(
            Cmd(
                args=spec.compile_args,
                env=_ENV,
                files=_streams(""),
                cpu_limit=_COMPILE_SECONDS * _NS_PER_SECOND,
                clock_limit=2 * _COMPILE_SECONDS * _NS_PER_SECOND,
                memory_limit=_COMPILE_MEMORY,
                proc_limit=_COMPILE_PROC_LIMIT,
                copy_in={spec.source_name: MemoryFile(content=source)},
                copy_out_cached=[spec.artifact],
            )
        )

    async def _run_case(
        self,
        spec: LanguageSpec,
        artifact_id: str,
        stdin: str,
        time_limit_seconds: int,
        memory_limit_mb: int,
    ) -> CaseRun:
        cpu_limit = time_limit_seconds * _NS_PER_SECOND
        result = await self.client.run(
            Cmd(
                args=spec.run_args,
                env=_ENV,
                files=_streams(stdin),
                cpu_limit=cpu_limit,
                clock_limit=2 * cpu_limit,
                memory_limit=memory_limit_mb * _MIB,
                proc_limit=spec.proc_limit,
                copy_in={spec.artifact: PreparedFile(file_id=artifact_id)},
            )
        )
        outcome = _outcome(result)
        files = result.files or {}
        output = files.get("stdout", "")
        stderr = files.get("stderr", "")
        stdout_overflow = len(output.encode()) > OUTPUT_MAX
        stderr_overflow = len(stderr.encode()) > OUTPUT_MAX
        if outcome is Outcome.OUTPUT_LIMIT and not stdout_overflow and stderr_overflow:
            outcome = Outcome.RUNTIME_ERROR
        elif outcome in {Outcome.OK, Outcome.RUNTIME_ERROR} and stdout_overflow:
            outcome = Outcome.OUTPUT_LIMIT
        return CaseRun(
            outcome=outcome,
            output=output,
            time_ms=result.time // _NS_PER_MS,
            memory_kb=result.memory // 1024,
        )


@asynccontextmanager
async def go_judge_runner() -> AsyncGenerator[CodeRunner]:
    async with create_http_client(settings) as http:
        yield GoJudgeRunner(GoJudgeClient(http))
