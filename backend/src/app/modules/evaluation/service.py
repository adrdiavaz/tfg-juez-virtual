from pathlib import PurePath

from app.modules.activity.exceptions import (
    ActivityHasSubmissions,
    ActivityNotFound,
    ActivityRetired,
)
from app.modules.activity.models import Activity, ProgrammingLanguage
from app.modules.activity.repository import ActivityRepository
from app.modules.evaluation.exceptions import InvalidSource, NoTestCases
from app.modules.evaluation.models import EvaluationJob, ReferenceSolution
from app.modules.evaluation.repository import EvaluationRepository
from app.modules.evaluation.schemas import ExecutionOut, ReferenceSolutionOut
from app.modules.evaluation.tasks import enqueue_evaluation
from app.modules.test_case.repository import TestCaseRepository
from app.modules.user.models import User

MAX_SOURCE_BYTES = 256 * 1024
MAX_FILENAME_LENGTH = 255

EXTENSIONS: dict[ProgrammingLanguage, set[str]] = {
    ProgrammingLanguage.PYTHON: {".py"},
    ProgrammingLanguage.JAVA: {".java"},
    ProgrammingLanguage.C: {".c"},
    ProgrammingLanguage.CPP: {".cpp", ".cc", ".cxx"},
}


def read_source(language: ProgrammingLanguage, filename: str, content: bytes) -> tuple[str, str]:
    name = PurePath(filename.replace("\x00", "").replace("\\", "/")).name
    if PurePath(name).suffix.lower() not in EXTENSIONS[language]:
        raise InvalidSource("wrong_extension")
    if len(content) > MAX_SOURCE_BYTES:
        raise InvalidSource("source_too_large")
    try:
        source = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise InvalidSource("source_not_utf8") from None
    if "\x00" in source:
        raise InvalidSource("source_not_utf8")
    if not source.strip():
        raise InvalidSource("source_empty")
    return name[-MAX_FILENAME_LENGTH:], source


class EvaluationService:
    def __init__(
        self,
        evaluations: EvaluationRepository,
        activities: ActivityRepository,
        cases: TestCaseRepository,
        teacher: User,
    ) -> None:
        self.evaluations = evaluations
        self.activities = activities
        self.cases = cases
        self.teacher = teacher

    async def _activity(self, activity_id: int) -> Activity:
        found = await self.activities.get_for_teacher(activity_id, self.teacher.id)
        if found is None:
            raise ActivityNotFound()
        return found[0]

    async def get_reference(self, activity_id: int) -> ReferenceSolutionOut | None:
        await self._activity(activity_id)
        reference = await self.evaluations.get_reference(activity_id)
        if reference is None:
            return None
        job = reference.job
        return ReferenceSolutionOut(
            filename=reference.filename,
            outdated=reference.outdated,
            status=job.status,
            verdict=job.verdict,
            compile_output=job.compile_output,
            executions=[ExecutionOut.model_validate(e) for e in job.executions],
        )

    async def validate_reference(
        self, activity_id: int, filename: str, content: bytes
    ) -> ReferenceSolutionOut:
        activity = await self._activity(activity_id)
        if not await self.evaluations.lock_activity(activity_id):
            raise ActivityNotFound()
        await self.evaluations.db.refresh(activity)
        if activity.is_retired:
            raise ActivityRetired()
        if activity.has_submissions:
            raise ActivityHasSubmissions()
        name, source = read_source(activity.language, filename, content)
        count, _ = await self.cases.usage(activity_id)
        if count == 0:
            raise NoTestCases()

        job = EvaluationJob(
            language=activity.language,
            time_limit_seconds=activity.time_limit_seconds,
            memory_limit_mb=activity.memory_limit_mb,
        )
        reference = ReferenceSolution(
            activity_id=activity_id, filename=name, source=source, job=job
        )
        await self.evaluations.replace_reference(reference)
        await enqueue_evaluation(self.evaluations.db, job.id)
        return ReferenceSolutionOut(
            filename=name,
            outdated=False,
            status=job.status,
            verdict=None,
            compile_output=None,
            executions=[],
        )
