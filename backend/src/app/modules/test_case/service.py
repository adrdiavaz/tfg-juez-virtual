from collections.abc import Sequence
from datetime import UTC, datetime

from app.modules.activity.exceptions import (
    ActivityHasSubmissions,
    ActivityNotFound,
    ActivityRetired,
    ExamAlreadyOpened,
)
from app.modules.activity.models import Activity
from app.modules.activity.repository import ActivityRepository
from app.modules.evaluation.repository import EvaluationRepository
from app.modules.test_case.exceptions import (
    ArchiveInvalid,
    CasesTooLarge,
    TestCaseNotFound,
    TooManyCases,
)
from app.modules.test_case.models import TestCase
from app.modules.test_case.repository import TestCaseRepository
from app.modules.test_case.schemas import (
    MAX_CASES,
    MAX_TOTAL_BYTES,
    TestCaseIn,
    TestCaseUpdateIn,
)
from app.modules.test_case.zip_import import parse_cases_zip
from app.modules.user.models import User


def _size(*texts: str) -> int:
    return sum(len(text.encode()) for text in texts)


class TestCaseService:
    def __init__(
        self,
        cases: TestCaseRepository,
        activities: ActivityRepository,
        evaluations: EvaluationRepository,
        teacher: User,
    ) -> None:
        self.cases = cases
        self.activities = activities
        self.evaluations = evaluations
        self.teacher = teacher

    async def _activity(self, activity_id: int) -> Activity:
        found = await self.activities.get_for_teacher(activity_id, self.teacher.id)
        if found is None:
            raise ActivityNotFound()
        return found[0]

    def _check_editable(self, activity: Activity) -> None:
        if activity.is_retired:
            raise ActivityRetired()
        if activity.has_submissions:
            raise ActivityHasSubmissions()
        if activity.is_exam_opened(datetime.now(UTC)):
            raise ExamAlreadyOpened()

    async def _editable(self, activity_id: int) -> Activity:
        activity = await self._activity(activity_id)
        self._check_editable(activity)
        return activity

    async def _lock_editable(self, activity_id: int) -> Activity:
        activity = await self._activity(activity_id)
        if not await self.evaluations.lock_activity(activity_id):
            raise ActivityNotFound()
        await self.evaluations.db.refresh(activity)
        self._check_editable(activity)
        return activity

    async def _get(self, activity_id: int, case_id: int) -> TestCase:
        case = await self.cases.get(activity_id, case_id)
        if case is None:
            raise TestCaseNotFound()
        return case

    async def _check_limits(self, activity_id: int, new_cases: int, new_bytes: int) -> None:
        count, total = await self.cases.usage(activity_id)
        if count + new_cases > MAX_CASES:
            raise TooManyCases()
        if total + new_bytes > MAX_TOTAL_BYTES:
            raise CasesTooLarge()

    async def _check_new(self, activity_id: int, cases: Sequence[TestCaseIn]) -> None:
        await self._check_limits(
            activity_id, len(cases), sum(_size(c.input, c.expected_output) for c in cases)
        )

    async def list(self, activity_id: int) -> Sequence[TestCase]:
        await self._activity(activity_id)
        return await self.cases.list(activity_id)

    async def create(self, activity_id: int, data: Sequence[TestCaseIn]) -> Sequence[TestCase]:
        await self._lock_editable(activity_id)
        await self._check_new(activity_id, data)
        cases = [TestCase(activity_id=activity_id, **case.model_dump()) for case in data]
        await self.cases.add(cases)
        await self.evaluations.mark_outdated(activity_id)
        return cases

    async def preview_import(self, activity_id: int, content: bytes) -> Sequence[TestCaseIn]:
        await self._editable(activity_id)
        cases, errors = parse_cases_zip(content)
        if errors:
            raise ArchiveInvalid(errors)
        await self._check_new(activity_id, cases)
        return cases

    async def update(self, activity_id: int, case_id: int, data: TestCaseUpdateIn) -> TestCase:
        await self._lock_editable(activity_id)
        case = await self._get(activity_id, case_id)
        changes = data.model_dump(exclude_unset=True)
        growth = _size(
            changes.get("input", case.input), changes.get("expected_output", case.expected_output)
        ) - _size(case.input, case.expected_output)
        if growth > 0:
            await self._check_limits(activity_id, 0, growth)
        if any(
            changes.get(f, getattr(case, f)) != getattr(case, f)
            for f in ("input", "expected_output")
        ):
            await self.evaluations.mark_outdated(activity_id)
        for field, value in changes.items():
            setattr(case, field, value)
        await self.cases.save()
        return case

    async def delete(self, activity_id: int, case_id: int) -> None:
        await self._lock_editable(activity_id)
        await self.cases.delete(await self._get(activity_id, case_id))
        await self.evaluations.mark_outdated(activity_id)
