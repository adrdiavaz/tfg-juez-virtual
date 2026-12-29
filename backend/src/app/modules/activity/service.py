from collections.abc import Sequence
from datetime import UTC, datetime

from app.modules.activity.exceptions import (
    ActivityAlreadyRetired,
    ActivityHasSubmissions,
    ActivityNotExam,
    ActivityNotFound,
    ActivityOwnerRequired,
    ActivityRetired,
    AlreadyCollaborator,
    CollaboratorNotFound,
    ExamAlreadyOpened,
    ExamCannotRemoveGroup,
    ExamCloseNotExtended,
    ExamNotOpen,
    InvalidExamSchedule,
    TeacherIsSubjectTeacher,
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
    ActivityTeacherOut,
    ActivityUpdateIn,
    ExamCloseExtendIn,
)
from app.modules.evaluation.repository import EvaluationRepository
from app.modules.group.exceptions import GroupNotFound
from app.modules.group.repository import GroupRepository
from app.modules.group.schemas import GroupOut, GroupRef
from app.modules.subject.exceptions import SubjectNotFound
from app.modules.subject.repository import SubjectRepository
from app.modules.subject.schemas import SubjectRef
from app.modules.teacher.exceptions import TeacherAmbiguous, TeacherDisabled, TeacherNotFound
from app.modules.user.models import AccountStatus, Role, User
from app.modules.user.repository import UserRepository
from app.modules.user.schemas import AccountOut


def _pick[T](new: T | None, current: T) -> T:
    return current if new is None else new


class ActivityService:
    def __init__(
        self,
        activities: ActivityRepository,
        subjects: SubjectRepository,
        users: UserRepository,
        groups: GroupRepository,
        evaluations: EvaluationRepository,
        teacher: User,
    ) -> None:
        self.activities = activities
        self.subjects = subjects
        self.users = users
        self.groups = groups
        self.evaluations = evaluations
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

    async def list_groups(self, activity_id: int) -> Sequence[GroupOut]:
        activity, _ = await self._get(activity_id)
        rows = await self.groups.list_in_subject(activity.subject_id)
        return [GroupOut.of(group, subject, n) for group, subject, n in rows]

    async def update(self, activity_id: int, data: ActivityUpdateIn) -> ActivityDetail:
        activity, role = await self._get(activity_id)
        if activity.is_retired:
            raise ActivityRetired()

        now = datetime.now(UTC)
        fields = data.model_fields_set

        new_title = _pick(data.title, activity.title)
        new_statement = _pick(data.statement, activity.statement)
        new_subject_id = _pick(data.subject_id, activity.subject_id)
        new_mode = _pick(data.mode, activity.mode)
        new_modality = _pick(data.modality, activity.modality)
        new_language = _pick(data.language, activity.language)
        new_time_limit = _pick(data.time_limit_seconds, activity.time_limit_seconds)
        new_memory_limit = _pick(data.memory_limit_mb, activity.memory_limit_mb)
        new_opens_at = data.opens_at if "opens_at" in fields else activity.opens_at
        new_closes_at = data.closes_at if "closes_at" in fields else activity.closes_at

        if new_subject_id != activity.subject_id and role is not ActivityRole.OWNER:
            raise ActivityOwnerRequired()

        if activity.has_submissions and (
            new_subject_id != activity.subject_id
            or new_mode != activity.mode
            or new_modality != activity.modality
            or new_language != activity.language
            or new_time_limit != activity.time_limit_seconds
            or new_memory_limit != activity.memory_limit_mb
        ):
            raise ActivityHasSubmissions()

        if new_subject_id != activity.subject_id and not await self.subjects.is_managed_by(
            new_subject_id, self.teacher.id
        ):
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

        subject_changed = new_subject_id != activity.subject_id
        groups_provided = "group_ids" in fields and data.group_ids is not None
        groups_updated = groups_provided or subject_changed
        target_group_ids: list[int] = []
        if groups_provided and data.group_ids is not None:
            current_group_ids = await self.activities.get_group_ids(activity.id)
            target_group_ids = await self._validate_groups(new_subject_id, data.group_ids)
            if activity.is_exam_opened(now) and set(current_group_ids) - set(target_group_ids):
                raise ExamCannotRemoveGroup()

        evaluation_changed = (
            new_language != activity.language
            or new_time_limit != activity.time_limit_seconds
            or new_memory_limit != activity.memory_limit_mb
        )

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
        if evaluation_changed:
            await self.evaluations.mark_outdated(activity.id)
        if groups_updated:
            await self.activities.set_groups(activity.id, target_group_ids)
        if subject_changed:
            await self.activities.drop_subject_teacher_collaborators(activity.id, new_subject_id)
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

    async def _teachers(self, activity: Activity) -> Sequence[ActivityTeacherOut]:
        owners = (await self.subjects.teachers([activity.subject_id])).get(activity.subject_id, [])
        collaborators = await self.activities.collaborators(activity)
        return [
            ActivityTeacherOut(**AccountOut.model_validate(u).model_dump(), role=role)
            for role, users in (
                (ActivityRole.OWNER, owners),
                (ActivityRole.COLLABORATOR, collaborators),
            )
            for u in users
        ]

    async def _find_teacher(self, credential: str) -> User:
        user = await self.users.get_by_credential(credential)
        if user is None or user.role is not Role.TEACHER:
            by_name = await self.users.by_full_name(Role.TEACHER, credential, limit=2)
            if len(by_name) > 1:
                raise TeacherAmbiguous()
            if not by_name:
                raise TeacherNotFound()
            user = by_name[0]
        return user

    async def _get_manageable(self, activity_id: int) -> Activity:
        activity, role = await self._get(activity_id)
        if role is not ActivityRole.OWNER:
            raise ActivityOwnerRequired()
        if activity.is_retired:
            raise ActivityRetired()
        return activity

    async def list_teachers(self, activity_id: int) -> Sequence[ActivityTeacherOut]:
        activity, _ = await self._get(activity_id)
        return await self._teachers(activity)

    async def add_collaborator(
        self, activity_id: int, credential: str
    ) -> Sequence[ActivityTeacherOut]:
        activity = await self._get_manageable(activity_id)
        user = await self._find_teacher(credential)
        if user.status is AccountStatus.DISABLED:
            raise TeacherDisabled()
        if await self.subjects.is_managed_by(activity.subject_id, user.id):
            raise TeacherIsSubjectTeacher()
        if not await self.activities.add_collaborator(activity.id, user.id):
            raise AlreadyCollaborator()
        return await self._teachers(activity)

    async def remove_collaborator(self, activity_id: int, teacher_id: int) -> None:
        activity = await self._get_manageable(activity_id)
        if not await self.activities.remove_collaborator(activity.id, teacher_id):
            raise CollaboratorNotFound()
