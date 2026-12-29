from dataclasses import dataclass

from app.modules.activity.models import ProgrammingLanguage


@dataclass(frozen=True)
class LanguageSpec:
    source_name: str
    compile_args: list[str]
    artifact: str
    run_args: list[str]
    proc_limit: int


LANGUAGES: dict[ProgrammingLanguage, LanguageSpec] = {
    ProgrammingLanguage.C: LanguageSpec(
        source_name="main.c",
        compile_args=["/usr/bin/gcc", "-O2", "-std=c17", "main.c", "-o", "main", "-lm"],
        artifact="main",
        run_args=["./main"],
        proc_limit=4,
    ),
    ProgrammingLanguage.CPP: LanguageSpec(
        source_name="main.cpp",
        compile_args=["/usr/bin/g++", "-O2", "-std=c++20", "main.cpp", "-o", "main"],
        artifact="main",
        run_args=["./main"],
        proc_limit=4,
    ),
    ProgrammingLanguage.PYTHON: LanguageSpec(
        source_name="main.py",
        compile_args=["/usr/bin/python3", "-m", "py_compile", "main.py"],
        artifact="main.py",
        run_args=["/usr/bin/python3", "main.py"],
        proc_limit=4,
    ),
    ProgrammingLanguage.JAVA: LanguageSpec(
        source_name="Main.java",
        compile_args=[
            "/bin/sh",
            "-c",
            "/usr/bin/javac -encoding UTF-8 -d out Main.java"
            " && /usr/bin/jar -J-Djava.io.tmpdir=. --create --file main.jar -C out .",
        ],
        artifact="main.jar",
        run_args=["/usr/bin/java", "-XX:+UseSerialGC", "-Xss64m", "-cp", "main.jar", "Main"],
        proc_limit=64,
    ),
}
