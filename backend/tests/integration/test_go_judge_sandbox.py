"""Runs real programs in go-judge (docker compose up -d go-judge)."""

import os
from collections.abc import AsyncGenerator

import httpx
import pytest

from app.core.config import settings
from app.integrations.go_judge.runner import OUTPUT_MAX, go_judge_runner
from app.modules.activity.models import ProgrammingLanguage as Lang
from app.modules.evaluation.runner import CaseRun, CodeRunner, Outcome


@pytest.fixture(scope="module", autouse=True)
def go_judge() -> None:
    headers = {"Authorization": f"Bearer {settings.go_judge_auth_token}"}
    try:
        httpx.get(f"{settings.go_judge_url}/version", headers=headers, timeout=2).raise_for_status()
    except httpx.HTTPError:
        # In CI a missing service must fail, not go unnoticed
        if os.getenv("CI"):
            raise
        pytest.skip("go-judge is not running")


@pytest.fixture
async def runner() -> AsyncGenerator[CodeRunner]:
    async with go_judge_runner() as r:
        yield r


def java(body: str, rest: str = "") -> str:
    return f"public class Main {{ public static void main(String[] a) {{ {body} }} {rest} }}"


DOUBLE = {
    Lang.C: '#include <stdio.h>\nint main(){int n;scanf("%d",&n);printf("%d\\n",n*2);}',
    Lang.CPP: "#include <iostream>\nint main(){int n;std::cin>>n;std::cout<<n*2<<'\\n';}",
    Lang.PYTHON: "print(int(input()) * 2)",
    Lang.JAVA: java("System.out.println(new java.util.Scanner(System.in).nextInt() * 2);"),
}
INVALID = {
    Lang.C: "int main(){ x }",
    Lang.CPP: "int main(){ x }",
    Lang.PYTHON: "def f(:\n  pass",
    Lang.JAVA: java("x"),
}
CRASH = {
    Lang.C: "#include <stdlib.h>\nint main(){abort();}",
    Lang.CPP: "int main(){throw 1;}",
    Lang.PYTHON: "print([][1])",
    Lang.JAVA: java("throw new RuntimeException();"),
}
LOOP = {
    Lang.C: "int main(){volatile int x=0;for(;;)x++;}",
    Lang.CPP: "int main(){volatile int x=0;for(;;)x=x+1;}",
    Lang.PYTHON: "while True: pass",
    Lang.JAVA: java("while (true) ;"),
}
# Keeps 400 MB alive, over the limit of 256
HOG_C = (
    "#include <stdlib.h>\n#include <string.h>\n#include <stdio.h>\n"
    "int main(){for(int i=0;i<400;i++){char*p=(char*)malloc(1<<20);memset(p,i,1<<20);"
    'printf("%d",p[i]);}}'
)
HOG = {
    Lang.C: HOG_C,
    Lang.CPP: HOG_C,
    Lang.PYTHON: "x = [bytearray(b'1' * 2**20) for _ in range(400)]\nprint(len(x))",
    Lang.JAVA: java(
        "var l = new java.util.ArrayList<byte[]>();"
        " for (int i = 0; i < 400; i++) { byte[] b = new byte[1 << 20];"
        " java.util.Arrays.fill(b, (byte) 1); l.add(b); }"
        " System.out.println(l.size());"
    ),
}

each_language = pytest.mark.parametrize("language", list(Lang))


async def run_one(
    runner: CodeRunner, language: Lang, source: str, stdin: str = "", seconds: int = 5
) -> CaseRun:
    report = await runner.run(language, source, [stdin], seconds, 256)
    assert report.compile_error is None
    return report.runs[0]


@each_language
async def test_runs_every_input_and_measures_it(runner: CodeRunner, language: Lang) -> None:
    report = await runner.run(language, DOUBLE[language], ["21", "-3"], 5, 256)

    assert report.compile_error is None
    assert [(r.outcome, r.output.strip()) for r in report.runs] == [
        (Outcome.OK, "42"),
        (Outcome.OK, "-6"),
    ]
    assert all(r.memory_kb > 0 for r in report.runs)


@each_language
async def test_compile_error(runner: CodeRunner, language: Lang) -> None:
    report = await runner.run(language, INVALID[language], [""], 5, 256)

    assert report.compile_error
    assert report.runs == []


@each_language
async def test_runtime_error(runner: CodeRunner, language: Lang) -> None:
    assert (await run_one(runner, language, CRASH[language])).outcome is Outcome.RUNTIME_ERROR


@each_language
async def test_time_limit(runner: CodeRunner, language: Lang) -> None:
    result = await run_one(runner, language, LOOP[language], seconds=1)

    assert result.outcome is Outcome.TIME_LIMIT


@each_language
async def test_memory_limit(runner: CodeRunner, language: Lang) -> None:
    assert (await run_one(runner, language, HOG[language])).outcome is Outcome.MEMORY_LIMIT


async def test_a_blocked_program_is_stopped_too(runner: CodeRunner) -> None:
    source = "import time\ntime.sleep(60)"

    assert (await run_one(runner, Lang.PYTHON, source, seconds=1)).outcome is Outcome.TIME_LIMIT


async def test_endless_output_is_cut(runner: CodeRunner) -> None:
    result = await run_one(runner, Lang.PYTHON, "while True: print('a' * 1000)")

    assert result.outcome is Outcome.OUTPUT_LIMIT


async def test_stderr_overflow_is_runtime_error(runner: CodeRunner) -> None:
    source = f"import sys; sys.stdout.write('ok'); sys.stderr.write('e' * {OUTPUT_MAX + 1})"

    assert (await run_one(runner, Lang.PYTHON, source)).outcome is Outcome.RUNTIME_ERROR


async def test_java_with_nested_classes(runner: CodeRunner) -> None:
    source = java(
        "Runnable r = new Runnable() { public void run() { System.out.print(new P(7).x()); } };"
        " r.run();",
        "record P(int x) {} ",
    )

    assert (await run_one(runner, Lang.JAVA, source)).output == "7"


async def test_java_garbage_does_not_count_as_memory_in_use(runner: CodeRunner) -> None:
    source = java(
        "long s = 0; for (int i = 0; i < 3000; i++) { byte[] b = new byte[1 << 20];"
        " b[i] = 1; s += b[i]; } System.out.print(s);"
    )

    assert (await run_one(runner, Lang.JAVA, source)).outcome is Outcome.OK


async def test_same_solution_gets_the_same_outcome(runner: CodeRunner) -> None:
    report = await runner.run(Lang.PYTHON, DOUBLE[Lang.PYTHON], ["2"] * 10, 5, 256)

    assert {(r.outcome, r.output) for r in report.runs} == {(Outcome.OK, "4\n")}


async def test_accented_text(runner: CodeRunner) -> None:
    for language, source in (
        (Lang.PYTHON, "print(input())"),
        (Lang.JAVA, java("System.out.println(new java.util.Scanner(System.in).nextLine());")),
    ):
        assert (await run_one(runner, language, source, "año ñ €\n")).output == "año ñ €\n"


async def allowed(runner: CodeRunner, statement: str) -> bool:
    source = f"try:\n    {statement}\n    print('yes')\nexcept OSError:\n    print('no')"
    result = await run_one(runner, Lang.PYTHON, source)
    assert result.output in {"yes\n", "no\n"}
    return result.output == "yes\n"


@pytest.mark.parametrize("host", ["1.1.1.1", "host.docker.internal", "127.0.0.1"])
async def test_there_is_no_network(runner: CodeRunner, host: str) -> None:
    connect = f"__import__('socket').create_connection(({host!r}, 5050), timeout=2)"

    assert not await allowed(runner, connect)


@pytest.mark.parametrize("path", ["/etc/shadow", "/opt/mount.yaml", "/proc/1/environ"])
async def test_server_files_cannot_be_read(runner: CodeRunner, path: str) -> None:
    source = f"try:\n    print(open({path!r}).read())\nexcept OSError:\n    print('no')"
    result = await run_one(runner, Lang.PYTHON, source)

    assert "ES_AUTH_TOKEN" not in result.output
    assert result.output == "no\n" or path.startswith("/proc")


async def test_the_system_cannot_be_written(runner: CodeRunner) -> None:
    assert not await allowed(runner, "open('/usr/written.txt', 'w')")


async def test_runs_do_not_share_files(runner: CodeRunner) -> None:
    source = (
        "import os\nfor d in ('.', '/tmp'):\n"
        "    print(os.path.exists(d + '/mark'))\n    open(d + '/mark', 'w').close()"
    )
    report = await runner.run(Lang.PYTHON, source, ["", ""], 5, 256)

    assert [r.output for r in report.runs] == ["False\nFalse\n"] * 2


async def test_processes_are_limited(runner: CodeRunner) -> None:
    source = "import os\nwhile True:\n    os.fork()"

    assert (await run_one(runner, Lang.PYTHON, source, seconds=1)).outcome is not Outcome.OK
