import json
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.integrations.go_judge.client import GoJudgeClient, create_http_client
from app.integrations.go_judge.runner import OUTPUT_MAX, GoJudgeRunner
from app.modules.activity.models import ProgrammingLanguage
from app.modules.evaluation.runner import CaseRun, Outcome, RunnerUnavailable, RunReport

COMPILED = {"status": "Accepted", "exitStatus": 0, "fileIds": {"main": "ID1"}}


def ran(status: str = "Accepted", **extra: Any) -> dict[str, Any]:
    return {"status": status, "exitStatus": 0, "time": 5_000_000, "memory": 2048, **extra}


class FakeServer:
    """Answers each POST /run in order and records every request."""

    def __init__(self, *answers: dict[str, Any] | httpx.Response) -> None:
        self.answers = list(answers)
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.method == "DELETE":
            return httpx.Response(200)
        answer = self.answers.pop(0)
        return answer if isinstance(answer, httpx.Response) else httpx.Response(200, json=[answer])

    @property
    def routes(self) -> list[str]:
        return [f"{r.method} {r.url.path}" for r in self.requests]

    def cmd(self, index: int) -> dict[str, Any]:
        return json.loads(self.requests[index].content)["cmd"][0]


async def execute(
    server: FakeServer,
    *inputs: str,
    language: ProgrammingLanguage = ProgrammingLanguage.C,
) -> RunReport:
    http = httpx.AsyncClient(
        transport=httpx.MockTransport(server), base_url="http://test", timeout=30
    )
    return await GoJudgeRunner(GoJudgeClient(http)).run(language, "source", inputs, 3, 64)


async def test_compiles_once_runs_every_input_and_deletes_the_artifact() -> None:
    server = FakeServer(COMPILED, ran(files={"stdout": "1"}), ran(files={"stdout": "2"}))

    report = await execute(server, "a", "b")

    assert report.compile_error is None
    assert report.runs == [
        CaseRun(outcome=Outcome.OK, output="1", time_ms=5, memory_kb=2),
        CaseRun(outcome=Outcome.OK, output="2", time_ms=5, memory_kb=2),
    ]
    assert server.routes == ["POST /run"] * 3 + ["DELETE /file/ID1"]
    assert server.cmd(0)["copyIn"] == {"main.c": {"content": "source"}}
    assert server.cmd(0)["copyOutCached"] == ["main"]
    assert server.cmd(2)["copyIn"] == {"main": {"fileId": "ID1"}}
    assert server.cmd(2)["files"][0] == {"content": "b"}


async def test_limits_are_sent_in_nanoseconds_and_bytes() -> None:
    server = FakeServer(COMPILED, ran())

    await execute(server, "")

    cmd = server.cmd(1)
    assert cmd["cpuLimit"] == 3_000_000_000
    assert cmd["clockLimit"] == 6_000_000_000
    assert cmd["memoryLimit"] == 64 * 1024 * 1024
    # The answer arrives when the program ends, so the wait includes its limit
    assert server.requests[1].extensions["timeout"]["read"] == 36


async def test_a_compile_error_returns_the_message_and_runs_nothing() -> None:
    server = FakeServer(ran("Nonzero Exit Status", files={"stderr": "main.c:1: error\n"}))

    report = await execute(server, "1")

    assert report == RunReport(compile_error="main.c:1: error", runs=[])
    assert server.routes == ["POST /run"]


@pytest.mark.parametrize(
    ("status", "outcome"),
    [
        ("Time Limit Exceeded", Outcome.TIME_LIMIT),
        ("Memory Limit Exceeded", Outcome.MEMORY_LIMIT),
        ("Output Limit Exceeded", Outcome.OUTPUT_LIMIT),
        ("Nonzero Exit Status", Outcome.RUNTIME_ERROR),
        ("Signalled", Outcome.RUNTIME_ERROR),
        ("Dangerous Syscall", Outcome.RUNTIME_ERROR),
    ],
)
async def test_every_status_has_an_outcome(status: str, outcome: Outcome) -> None:
    report = await execute(FakeServer(COMPILED, ran(status)), "")

    assert report.runs[0].outcome is outcome


@pytest.mark.parametrize(
    "answer",
    [
        ran("Internal Error"),
        ran("File Error"),
        ran("Unknown Status"),
        httpx.Response(500),
        httpx.Response(200, json={"not": "a list"}),
        httpx.Response(200, json=[]),
        httpx.Response(200, text="<html>"),
    ],
)
async def test_a_service_failure_is_not_a_result_and_still_deletes_the_artifact(
    answer: dict[str, Any] | httpx.Response,
) -> None:
    server = FakeServer(COMPILED, answer)

    with pytest.raises(RunnerUnavailable):
        await execute(server, "")

    assert server.routes[-1] == "DELETE /file/ID1"


async def test_compiling_without_artifact_is_a_service_failure() -> None:
    with pytest.raises(RunnerUnavailable):
        await execute(FakeServer(ran()), "")


async def test_connection_errors_are_a_service_failure() -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    http = httpx.AsyncClient(transport=httpx.MockTransport(refuse), base_url="http://test")
    with pytest.raises(RunnerUnavailable):
        await GoJudgeRunner(GoJudgeClient(http)).run(ProgrammingLanguage.C, "", [""], 1, 64)


def test_the_token_is_sent_only_when_there_is_one() -> None:
    with_token = create_http_client(Settings(go_judge_auth_token="secret"))  # type: ignore[call-arg]
    without = create_http_client(Settings(go_judge_auth_token=""))  # type: ignore[call-arg]

    assert with_token.headers["Authorization"] == "Bearer secret"
    assert "Authorization" not in without.headers


async def test_stderr_overflow_is_runtime_error_not_output_limit() -> None:
    server = FakeServer(
        COMPILED,
        ran("Output Limit Exceeded", files={"stdout": "ok", "stderr": "e" * (OUTPUT_MAX + 1)}),
    )

    report = await execute(server, "")

    assert report.runs[0].outcome is Outcome.RUNTIME_ERROR


async def test_stdout_overflow_with_nonzero_exit_is_output_limit() -> None:
    server = FakeServer(
        COMPILED,
        ran("Nonzero Exit Status", files={"stdout": "a" * (OUTPUT_MAX + 1), "stderr": ""}),
    )

    report = await execute(server, "")

    assert report.runs[0].outcome is Outcome.OUTPUT_LIMIT


async def test_stops_before_running_remaining_cases_when_requested() -> None:
    server = FakeServer(COMPILED, ran(files={"stdout": "1"}), ran(files={"stdout": "2"}))
    checks = 0

    async def should_stop() -> bool:
        nonlocal checks
        checks += 1
        return checks > 1

    http = httpx.AsyncClient(
        transport=httpx.MockTransport(server), base_url="http://test", timeout=30
    )
    report = await GoJudgeRunner(GoJudgeClient(http)).run(
        ProgrammingLanguage.C, "source", ("a", "b"), 3, 64, should_stop=should_stop
    )

    assert report == RunReport(compile_error=None, runs=[])
    assert server.routes == ["POST /run", "POST /run", "DELETE /file/ID1"]
