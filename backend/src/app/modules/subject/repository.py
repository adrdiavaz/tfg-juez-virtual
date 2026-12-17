from collections.abc import Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import Activity
from app.modules.group.models import Group, GroupMember
from app.modules.subject.models import Subject, SubjectTeacher
from app.modules.user.models import User


class SubjectRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get(self, subject_id: int) -> Subject | None:
        return await self.db.get(Subject, subject_id)

    async def add(self, subject: Subject, teacher_id: int) -> None:
        async with self.db.begin_nested():
            self.db.add(subject)
            await self.db.flush()
            self.db.add(SubjectTeacher(subject_id=subject.id, teacher_id=teacher_id))
            await self.db.flush()

    async def managed_by(self, teacher_id: int) -> Sequence[Subject]:
        result = await self.db.scalars(
            select(Subject)
            .join(SubjectTeacher, SubjectTeacher.subject_id == Subject.id)
            .where(SubjectTeacher.teacher_id == teacher_id)
            .order_by(Subject.name, Subject.id)
        )
        return result.all()

    async def is_managed_by(self, subject_id: int, teacher_id: int) -> bool:
        return (
            await self.db.get(SubjectTeacher, {"subject_id": subject_id, "teacher_id": teacher_id})
            is not None
        )

    async def teachers(self, subject_ids: Sequence[int]) -> dict[int, list[User]]:
        rows = await self.db.execute(
            select(SubjectTeacher.subject_id, User)
            .join(User, User.id == SubjectTeacher.teacher_id)
            .where(SubjectTeacher.subject_id.in_(subject_ids))
            .order_by(User.username, User.id)
        )
        grouped: dict[int, list[User]] = {}
        for subject_id, teacher in rows.all():
            grouped.setdefault(subject_id, []).append(teacher)
        return grouped

    async def counts(self, subject_ids: Sequence[int]) -> dict[int, tuple[int, int]]:
        rows = await self.db.execute(
            select(
                Group.subject_id,
                func.count(func.distinct(Group.id)),
                func.count(func.distinct(GroupMember.student_id)),
            )
            .outerjoin(GroupMember, GroupMember.group_id == Group.id)
            .where(Group.subject_id.in_(subject_ids))
            .group_by(Group.subject_id)
        )
        return {subject_id: (groups, students) for subject_id, groups, students in rows.all()}

    async def delete(self, subject: Subject) -> None:
        await self.db.delete(subject)
        await self.db.flush()

    async def rename(self, subject: Subject, name: str) -> None:
        async with self.db.begin_nested():
            subject.name = name
            await self.db.flush()

    async def add_teacher(self, subject_id: int, teacher_id: int) -> None:
        await self.db.execute(
            insert(SubjectTeacher)
            .values(subject_id=subject_id, teacher_id=teacher_id)
            .on_conflict_do_nothing()
        )

    async def remove_teacher(self, subject_id: int, teacher_id: int) -> None:
        await self.db.execute(
            delete(SubjectTeacher).where(
                SubjectTeacher.subject_id == subject_id, SubjectTeacher.teacher_id == teacher_id
            )
        )

    async def teacher_count(self, subject_id: int) -> int:
        return (
            await self.db.scalar(
                select(func.count()).where(SubjectTeacher.subject_id == subject_id)
            )
            or 0
        )

    async def has_activities(self, subject_id: int) -> bool:
        return (
            await self.db.scalar(
                select(Activity.id).where(Activity.subject_id == subject_id).limit(1)
            )
            is not None
        )
