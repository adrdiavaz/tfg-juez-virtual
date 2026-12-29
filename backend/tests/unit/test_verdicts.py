import pytest

from app.modules.evaluation.models import Verdict
from app.modules.evaluation.runner import CaseRun, Outcome
from app.modules.evaluation.verdicts import case_verdict, global_verdict


def run(output: str = "", outcome: Outcome = Outcome.OK) -> CaseRun:
    return CaseRun(outcome=outcome, output=output, time_ms=1, memory_kb=1)


@pytest.mark.parametrize(
    ("output", "expected"),
    [
        ("5", "5"),
        ("5\n", "5"),
        ("5", "5\n\n"),
        ("1 \t\n2  \n", "1\n2"),
        ("1\r\n2\r\n", "1\n2\n"),
        ("5\n  \n", "5"),
    ],
)
def test_trailing_whitespace_and_final_line_breaks_do_not_count(output: str, expected: str) -> None:
    assert case_verdict(run(output), expected) is Verdict.ACCEPTED


@pytest.mark.parametrize(
    ("output", "expected"),
    [
        ("6", "5"),
        ("", "5"),
        (" 5", "5"),
        ("1  2", "1 2"),
        ("\n5", "5"),
        ("1\n\n2", "1\n2"),
        ("Hola", "hola"),
        ("5.0", "5"),
    ],
)
def test_any_other_difference_is_a_wrong_answer(output: str, expected: str) -> None:
    assert case_verdict(run(output), expected) is Verdict.WRONG_ANSWER


@pytest.mark.parametrize(
    ("outcome", "verdict"),
    [
        (Outcome.TIME_LIMIT, Verdict.TIME_LIMIT_EXCEEDED),
        (Outcome.MEMORY_LIMIT, Verdict.MEMORY_LIMIT_EXCEEDED),
        (Outcome.RUNTIME_ERROR, Verdict.RUNTIME_ERROR),
        (Outcome.OUTPUT_LIMIT, Verdict.WRONG_ANSWER),
    ],
)
def test_a_failed_run_is_never_accepted_even_with_the_right_output(
    outcome: Outcome, verdict: Verdict
) -> None:
    assert case_verdict(run("5", outcome), "5") is verdict


def test_global_verdict_is_accepted_or_the_first_failure() -> None:
    ok, wrong, slow = Verdict.ACCEPTED, Verdict.WRONG_ANSWER, Verdict.TIME_LIMIT_EXCEEDED

    assert global_verdict([ok, ok]) is ok
    assert global_verdict([ok, slow, wrong]) is slow
    assert global_verdict([wrong, slow]) is wrong
