from collections.abc import Collection, Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, and_, delete, exists, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import (
    Activity,
    ActivityCollaborator,
    ActivityGroup,
    ActivityMode,
    ActivityRole,
    ActivityStatus,
)
from app.modules.group.models import Group
from app.modules.group.schemas import GroupRef
from app.modules.subject.models import Subject, SubjectTeacher
from app.modules.user.models import User


def _accessible_to(teacher_id: int) -> ColumnElement[bool]:
    is_subject_teacher = exists(
        select(1).where(
            SubjectTeacher.subject_id == Activity.subject_id,
            SubjectTeacher.teacher_id == teacher_id,
        )
    )
    is_collaborator = exists(
        select(1).where(
            ActivityCollaborator.activity_id == Activity.id,
            ActivityCollaborator.teacher_id == teacher_id,
        )
    )
    return or_(is_subject_teacher, is_collaborator)


def _matches_status(status: ActivityStatus, now: datetime) -> ColumnElement[bool]:
    if status is ActivityStatus.RETIRED:
        return Activity.retired_at.is_not(None)
    if status is ActivityStatus.UPCOMING:
        return and_(
            Activity.retired_at.is_(None),
            Activity.mode == ActivityMode.EXAM,
            Activity.opens_at > now,
        )
    if status is ActivityStatus.CLOSED:
        return and_(
            Activity.retired_at.is_(None),
            Activity.mode == ActivityMode.EXAM,
            Activity.closes_at <= now,
        )
    return and_(
        Activity.retired_at.is_(None),
        or_(
            Activity.mode == ActivityMode.STUDY,
            and_(
                Activity.mode == ActivityMode.EXAM,
                Activity.opens_at <= now,
                Activity.closes_at > now,
            ),
        ),
    )


class ActivityRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_for_teacher(
        self,
        teacher_id: int,
        *,
        search: str | None,
        mode: ActivityMode | None,
        status: ActivityStatus | None,
        subject_id: int | None,
        group_id: int | None,
        now: datetime,
        limit: int,
        offset: int,
    ) -> tuple[Sequence[Activity], int]:
        where: list[ColumnElement[bool]] = [_accessible_to(teacher_id)]
        if search:
            where.append(Activity.title.icontains(search, autoescape=True))
        if mode is not None:
            where.append(Activity.mode == mode)
        if status is not None:
            where.append(_matches_status(status, now))
        if subject_id is not None:
            where.append(Activity.subject_id == subject_id)
        if group_id is not None:
            where.append(
                exists(
                    select(1).where(
                        ActivityGroup.activity_id == Activity.id,
                        ActivityGroup.group_id == group_id,
                    )
                )
            )

        total = await self.db.scalar(select(func.count()).select_from(Activity).where(*where))
        page = await self.db.scalars(
            select(Activity)
            .where(*where)
            .order_by(Activity.created_at.desc(), Activity.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return page.all(), total or 0

    async def get_for_teacher(
        self, activity_id: int, teacher_id: int
    ) -> tuple[Activity, ActivityRole] | None:
        activity = await self.db.get(Activity, activity_id)
        if activity is None:
            return None
        subject_teacher = await self.db.get(
            SubjectTeacher, {"subject_id": activity.subject_id, "teacher_id": teacher_id}
        )
        if subject_teacher is not None:
            return activity, ActivityRole.OWNER
        collaborator = await self.db.get(
            ActivityCollaborator, {"activity_id": activity_id, "teacher_id": teacher_id}
        )
        if collaborator is not None:
            return activity, ActivityRole.COLLABORATOR
        return None

    async def managed_subject_ids(self, teacher_id: int, subject_ids: Collection[int]) -> set[int]:
        if not subject_ids:
            return set()
        result = await self.db.scalars(
            select(SubjectTeacher.subject_id).where(
                SubjectTeacher.teacher_id == teacher_id,
                SubjectTeacher.subject_id.in_(subject_ids),
            )
        )
        return set(result.all())

    async def subjects_map(self, subject_ids: Collection[int]) -> dict[int, Subject]:
        if not subject_ids:
            return {}
        result = await self.db.scalars(select(Subject).where(Subject.id.in_(subject_ids)))
        return {subject.id: subject for subject in result.all()}

    async def groups_map(self, activity_ids: Collection[int]) -> dict[int, list[GroupRef]]:
        if not activity_ids:
            return {}
        rows = await self.db.execute(
            select(ActivityGroup.activity_id, Group.id, Group.name, Subject.id, Subject.name)
            .join(Group, Group.id == ActivityGroup.group_id)
            .join(Subject, Subject.id == Group.subject_id)
            .where(ActivityGroup.activity_id.in_(activity_ids))
            .order_by(Group.name, Group.id)
        )
        grouped: dict[int, list[GroupRef]] = {}
        for activity_id, group_id, name, subject_id, subject_name in rows.all():
            grouped.setdefault(activity_id, []).append(
                GroupRef(id=group_id, name=name, subject_id=subject_id, subject_name=subject_name)
            )
        return grouped

    async def groups_in_subject(
        self, subject_id: int, group_ids: Collection[int]
    ) -> Sequence[Group]:
        if not group_ids:
            return []
        result = await self.db.scalars(
            select(Group).where(Group.subject_id == subject_id, Group.id.in_(group_ids))
        )
        return result.all()

    async def get_group_ids(self, activity_id: int) -> list[int]:
        result = await self.db.scalars(
            select(ActivityGroup.group_id).where(ActivityGroup.activity_id == activity_id)
        )
        return list(result.all())

    async def set_groups(self, activity_id: int, group_ids: Collection[int]) -> None:
        await self.db.execute(delete(ActivityGroup).where(ActivityGroup.activity_id == activity_id))
        unique_ids = list(dict.fromkeys(group_ids))
        if not unique_ids:
            return
        await self.db.execute(
            insert(ActivityGroup)
            .values([{"activity_id": activity_id, "group_id": gid} for gid in unique_ids])
            .on_conflict_do_nothing()
        )

    async def collaborators(self, activity: Activity) -> Sequence[User]:
        result = await self.db.scalars(
            select(User)
            .join(ActivityCollaborator, ActivityCollaborator.teacher_id == User.id)
            .where(
                ActivityCollaborator.activity_id == activity.id,
                ~exists(
                    select(1).where(
                        SubjectTeacher.subject_id == activity.subject_id,
                        SubjectTeacher.teacher_id == User.id,
                    )
                ),
            )
            .order_by(User.username, User.id)
        )
        return result.all()

    async def drop_collaborations(self, teacher_id: int, subject_id: int) -> None:
        await self.db.execute(
            delete(ActivityCollaborator).where(
                ActivityCollaborator.teacher_id == teacher_id,
                ActivityCollaborator.activity_id.in_(
                    select(Activity.id).where(Activity.subject_id == subject_id)
                ),
            )
        )

    async def drop_subject_teacher_collaborators(self, activity_id: int, subject_id: int) -> None:
        await self.db.execute(
            delete(ActivityCollaborator).where(
                ActivityCollaborator.activity_id == activity_id,
                ActivityCollaborator.teacher_id.in_(
                    select(SubjectTeacher.teacher_id).where(SubjectTeacher.subject_id == subject_id)
                ),
            )
        )

    async def add_collaborator(self, activity_id: int, teacher_id: int) -> bool:
        added = await self.db.scalar(
            insert(ActivityCollaborator)
            .values(activity_id=activity_id, teacher_id=teacher_id)
            .on_conflict_do_nothing()
            .returning(ActivityCollaborator.teacher_id)
        )
        return added is not None

    async def remove_collaborator(self, activity_id: int, teacher_id: int) -> bool:
        removed = await self.db.scalar(
            delete(ActivityCollaborator)
            .where(
                ActivityCollaborator.activity_id == activity_id,
                ActivityCollaborator.teacher_id == teacher_id,
            )
            .returning(ActivityCollaborator.teacher_id)
        )
        return removed is not None

    async def add(self, activity: Activity) -> None:
        self.db.add(activity)
        await self.db.flush()
        await self.db.refresh(activity)

    async def save(self, activity: Activity) -> None:
        await self.db.flush()
        await self.db.refresh(activity)

    async def delete(self, activity: Activity) -> None:
        await self.db.delete(activity)
        await self.db.flush()
