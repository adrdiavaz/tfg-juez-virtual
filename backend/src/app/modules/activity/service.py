from collections.abc import Sequence
from datetime import UTC, datetime

from app.modules.activity.exceptions import (
    ActivityAlreadyRetired,
    ActivityHasSubmissions,
    ActivityNotExam,
    ActivityNotFound,
    ActivityOwnerRequired,
    ActivityRetired,
    ExamAlreadyOpened,
    ExamCannotRemoveGroup,
    ExamCloseNotExtended,
    ExamNotOpen,
    InvalidExamSchedule,
)
from app.modules.activity.models import (
    Activity,
    ActivityMode,
    ActivityRole,
    ActivityStatus,
)
from app.modules.activity.repository import ActivityRepository
from app.modules.activity.schemas import (
    ActivityCreateIn,
    ActivityDeleteOutcome,
    ActivityDeleteResult,
    ActivityDetail,
    ActivityPage,
    ActivitySummary,
    ActivityUpdateIn,
    ExamCloseExtendIn,
)
from app.modules.group.exceptions import GroupNotFound
from app.modules.group.schemas import GroupRef
from app.modules.subject.exceptions import SubjectNotFound
from app.modules.subject.repository import SubjectRepository
from app.modules.subject.schemas import SubjectRef
from app.modules.user.models import User


class ActivityService:
    def __init__(
        self,
        activities: ActivityRepository,
        subjects: SubjectRepository,
        teacher: User,
    ) -> None:
        self.activities = activities
        self.subjects = subjects
        self.teacher = teacher

    async def _context(
        self, activities: Sequence[Activity]
    ) -> tuple[set[int], dict[int, SubjectRef], dict[int, list[GroupRef]]]:
        if not activities:
            return set(), {}, {}
        activity_ids = [a.id for a in activities]
        subject_ids = {a.subject_id for a in activities}
        managed = await self.activities.managed_subject_ids(self.teacher.id, subject_ids)
        subjects = await self.activities.subjects_map(subject_ids)
        groups = await self.activities.groups_map(activity_ids)
        return (
            managed,
            {sid: SubjectRef.model_validate(s) for sid, s in subjects.items()},
            groups,
        )

    def _summary(
        self,
        activity: Activity,
        role: ActivityRole,
        subject: SubjectRef,
        groups: list[GroupRef],
        now: datetime,
    ) -> ActivitySummary:
        return ActivitySummary(
            id=activity.id,
            title=activity.title,
            subject=subject,
            groups=groups,
            mode=activity.mode,
            modality=activity.modality,
            language=activity.language,
            status=activity.current_status(now),
            my_role=role,
            opens_at=activity.opens_at,
            closes_at=activity.closes_at,
            retired_at=activity.retired_at,
            submission_count=activity.submission_count,
            created_at=activity.created_at,
            updated_at=activity.updated_at,
        )

    async def _detail(
        self, activity: Activity, role: ActivityRole, now: datetime
    ) -> ActivityDetail:
        _, subjects, groups = await self._context([activity])
        return ActivityDetail(
            id=activity.id,
            title=activity.title,
            statement=activity.statement,
            subject=subjects[activity.subject_id],
            groups=groups.get(activity.id, []),
            mode=activity.mode,
            modality=activity.modality,
            language=activity.language,
            time_limit_seconds=activity.time_limit_seconds,
            memory_limit_mb=activity.memory_limit_mb,
            status=activity.current_status(now),
            my_role=role,
            opens_at=activity.opens_at,
            closes_at=activity.closes_at,
            retired_at=activity.retired_at,
            submission_count=activity.submission_count,
            created_at=activity.created_at,
            updated_at=activity.updated_at,
        )

    async def _get(self, activity_id: int) -> tuple[Activity, ActivityRole]:
        found = await self.activities.get_for_teacher(activity_id, self.teacher.id)
        if found is None:
            raise ActivityNotFound()
        return found

    async def _validate_groups(self, subject_id: int, group_ids: Sequence[int]) -> list[int]:
        unique_ids = list(dict.fromkeys(group_ids))
        if not unique_ids:
            return []
        found = await self.activities.groups_in_subject(subject_id, unique_ids)
        if len(found) != len(unique_ids):
            raise GroupNotFound()
        return unique_ids

    async def list(
        self,
        *,
        page: int,
        page_size: int,
        search: str | None = None,
        mode: ActivityMode | None = None,
        status: ActivityStatus | None = None,
        subject_id: int | None = None,
        group_id: int | None = None,
    ) -> ActivityPage:
        now = datetime.now(UTC)
        clean_search = search.strip() if search else None
        items, total = await self.activities.list_for_teacher(
            self.teacher.id,
            search=clean_search or None,
            mode=mode,
            status=status,
            subject_id=subject_id,
            group_id=group_id,
            now=now,
            limit=page_size,
            offset=(page - 1) * page_size,
        )
        managed, subjects, groups = await self._context(items)
        return ActivityPage(
            items=[
                self._summary(
                    a,
                    ActivityRole.OWNER if a.subject_id in managed else ActivityRole.COLLABORATOR,
                    subjects[a.subject_id],
                    groups.get(a.id, []),
                    now,
                )
                for a in items
            ],
            total=total,
            page=page,
            page_size=page_size,
        )

    async def create(self, data: ActivityCreateIn) -> ActivityDetail:
        if not await self.subjects.is_managed_by(data.subject_id, self.teacher.id):
            raise SubjectNotFound()
        group_ids = await self._validate_groups(data.subject_id, data.group_ids)

        now = datetime.now(UTC)
        if data.mode is ActivityMode.EXAM and data.opens_at is not None and data.opens_at <= now:
            raise InvalidExamSchedule("open_must_be_in_future")

        activity = Activity(
            title=data.title,
            statement=data.statement,
            subject_id=data.subject_id,
            mode=data.mode,
            modality=data.modality,
            language=data.language,
            time_limit_seconds=data.time_limit_seconds,
            memory_limit_mb=data.memory_limit_mb,
            opens_at=data.opens_at,
            closes_at=data.closes_at,
            owner_id=self.teacher.id,
        )
        await self.activities.add(activity)
        if group_ids:
            await self.activities.set_groups(activity.id, group_ids)
        return await self._detail(activity, ActivityRole.OWNER, now)

    async def get(self, activity_id: int) -> ActivityDetail:
        activity, role = await self._get(activity_id)
        return await self._detail(activity, role, datetime.now(UTC))

    async def update(self, activity_id: int, data: ActivityUpdateIn) -> ActivityDetail:
        activity, role = await self._get(activity_id)
        if activity.is_retired:
            raise ActivityRetired()

        now = datetime.now(UTC)
        fields = data.model_fields_set

        new_title = data.title if "title" in fields and data.title is not None else activity.title
        new_statement = (
            data.statement
            if "statement" in fields and data.statement is not None
            else activity.statement
        )
        new_subject_id = (
            data.subject_id
            if "subject_id" in fields and data.subject_id is not None
            else activity.subject_id
        )
        new_mode = data.mode if "mode" in fields and data.mode is not None else activity.mode
        new_modality = (
            data.modality
            if "modality" in fields and data.modality is not None
            else activity.modality
        )
        new_language = (
            data.language
            if "language" in fields and data.language is not None
            else activity.language
        )
        new_time_limit = (
            data.time_limit_seconds
            if "time_limit_seconds" in fields and data.time_limit_seconds is not None
            else activity.time_limit_seconds
        )
        new_memory_limit = (
            data.memory_limit_mb
            if "memory_limit_mb" in fields and data.memory_limit_mb is not None
            else activity.memory_limit_mb
        )
        new_opens_at = data.opens_at if "opens_at" in fields else activity.opens_at
        new_closes_at = data.closes_at if "closes_at" in fields else activity.closes_at

        if activity.has_submissions and (
            new_subject_id != activity.subject_id
            or new_mode != activity.mode
            or new_modality != activity.modality
            or new_language != activity.language
            or new_time_limit != activity.time_limit_seconds
            or new_memory_limit != activity.memory_limit_mb
        ):
            raise ActivityHasSubmissions()

        if new_subject_id != activity.subject_id:
            if role is not ActivityRole.OWNER:
                raise ActivityOwnerRequired()
            if not await self.subjects.is_managed_by(new_subject_id, self.teacher.id):
                raise SubjectNotFound()

        if activity.is_exam_opened(now) and (
            new_subject_id != activity.subject_id
            or new_mode != activity.mode
            or new_modality != activity.modality
            or new_language != activity.language
            or new_time_limit != activity.time_limit_seconds
            or new_memory_limit != activity.memory_limit_mb
            or new_opens_at != activity.opens_at
            or new_closes_at != activity.closes_at
        ):
            raise ExamAlreadyOpened()

        if new_mode is ActivityMode.STUDY:
            if ("opens_at" in fields and data.opens_at is not None) or (
                "closes_at" in fields and data.closes_at is not None
            ):
                raise InvalidExamSchedule("study_cannot_have_dates")
            new_opens_at = None
            new_closes_at = None
        else:
            if new_opens_at is None or new_closes_at is None:
                raise InvalidExamSchedule("exam_dates_required")
            if (
                activity.mode is ActivityMode.STUDY or new_opens_at != activity.opens_at
            ) and new_opens_at <= now:
                raise InvalidExamSchedule("open_must_be_in_future")
            if new_closes_at <= new_opens_at:
                raise InvalidExamSchedule("close_must_be_after_open")

        current_group_ids = await self.activities.get_group_ids(activity.id)
        groups_updated = "group_ids" in fields and data.group_ids is not None
        target_group_ids = (
            await self._validate_groups(new_subject_id, data.group_ids)
            if groups_updated and data.group_ids is not None
            else await self._validate_groups(new_subject_id, current_group_ids)
        )
        if (
            groups_updated
            and activity.mode is ActivityMode.EXAM
            and activity.current_status(now) is ActivityStatus.OPEN
            and set(current_group_ids) - set(target_group_ids)
        ):
            raise ExamCannotRemoveGroup()

        activity.title = new_title
        activity.statement = new_statement
        activity.subject_id = new_subject_id
        activity.mode = new_mode
        activity.modality = new_modality
        activity.language = new_language
        activity.time_limit_seconds = new_time_limit
        activity.memory_limit_mb = new_memory_limit
        activity.opens_at = new_opens_at
        activity.closes_at = new_closes_at
        activity.updated_at = now

        await self.activities.save(activity)
        if groups_updated:
            await self.activities.set_groups(activity.id, target_group_ids)
        return await self._detail(activity, role, now)

    async def extend_close(self, activity_id: int, data: ExamCloseExtendIn) -> ActivityDetail:
        activity, role = await self._get(activity_id)
        if activity.is_retired:
            raise ActivityRetired()
        if activity.mode is not ActivityMode.EXAM:
            raise ActivityNotExam()

        now = datetime.now(UTC)
        if activity.current_status(now) is not ActivityStatus.OPEN:
            raise ExamNotOpen()
        if activity.closes_at is None or data.closes_at <= activity.closes_at:
            raise ExamCloseNotExtended()

        activity.extend_close(data.closes_at, now)
        activity.updated_at = now
        await self.activities.save(activity)
        return await self._detail(activity, role, now)

    async def delete(self, activity_id: int) -> ActivityDeleteResult:
        activity, role = await self._get(activity_id)
        if role is not ActivityRole.OWNER:
            raise ActivityOwnerRequired()
        if activity.is_retired:
            raise ActivityAlreadyRetired()

        if activity.has_submissions:
            now = datetime.now(UTC)
            activity.retire(now)
            activity.updated_at = now
            await self.activities.save(activity)
            return ActivityDeleteResult(
                outcome=ActivityDeleteOutcome.RETIRED,
                activity=await self._detail(activity, role, now),
            )

        await self.activities.delete(activity)
        return ActivityDeleteResult(outcome=ActivityDeleteOutcome.DELETED, activity=None)
