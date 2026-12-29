from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol

from app.modules.activity.models import ProgrammingLanguage


class RunnerUnavailable(Exception):
    pass


class Outcome(StrEnum):
    OK = "ok"
    TIME_LIMIT = "time_limit"
    MEMORY_LIMIT = "memory_limit"
    OUTPUT_LIMIT = "output_limit"
    RUNTIME_ERROR = "runtime_error"


@dataclass(frozen=True)
class CaseRun:
    outcome: Outcome
    output: str
    time_ms: int
    memory_kb: int


@dataclass(frozen=True)
class RunReport:
    compile_error: str | None
    runs: list[CaseRun]


class CodeRunner(Protocol):
    async def run(
        self,
        language: ProgrammingLanguage,
        source: str,
        inputs: Sequence[str],
        time_limit_seconds: int,
        memory_limit_mb: int,
        *,
        should_stop: Callable[[], Awaitable[bool]] | None = None,
    ) -> RunReport: ...
