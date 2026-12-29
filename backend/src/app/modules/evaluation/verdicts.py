from collections.abc import Sequence

from app.modules.evaluation.models import Verdict
from app.modules.evaluation.runner import CaseRun, Outcome

_FAILURES = {
    Outcome.TIME_LIMIT: Verdict.TIME_LIMIT_EXCEEDED,
    Outcome.MEMORY_LIMIT: Verdict.MEMORY_LIMIT_EXCEEDED,
    Outcome.RUNTIME_ERROR: Verdict.RUNTIME_ERROR,
    Outcome.OUTPUT_LIMIT: Verdict.WRONG_ANSWER,
}


def normalize_output(text: str) -> str:
    return "\n".join(line.rstrip() for line in text.split("\n")).rstrip("\n")


def case_verdict(run: CaseRun, expected_output: str) -> Verdict:
    if run.outcome is not Outcome.OK:
        return _FAILURES[run.outcome]
    if normalize_output(run.output) == normalize_output(expected_output):
        return Verdict.ACCEPTED
    return Verdict.WRONG_ANSWER


def global_verdict(verdicts: Sequence[Verdict]) -> Verdict:
    return next((v for v in verdicts if v is not Verdict.ACCEPTED), Verdict.ACCEPTED)
