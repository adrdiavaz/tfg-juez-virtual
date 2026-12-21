from collections.abc import Collection, Sequence

from sqlalchemy import ColumnElement, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.group.models import Group, GroupMember
from app.modules.group.schemas import GroupRef
from app.modules.subject.models import Subject, SubjectTeacher
from app.modules.user.models import Role, User


def in_group(group_id: int) -> ColumnElement[bool]:
    return User.id.in_(select(GroupMember.student_id).where(GroupMember.group_id == group_id))


def _managed(teacher_id: int) -> ColumnElement[bool]:
    return Group.subject_id.in_(
        select(SubjectTeacher.subject_id).where(SubjectTeacher.teacher_id == teacher_id)
    )


class GroupRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get(self, group_id: int) -> Group | None:
        return await self.db.get(Group, group_id)

    async def add(self, group: Group) -> None:
        async with self.db.begin_nested():
            self.db.add(group)
            await self.db.flush()

    async def subject_name(self, subject_id: int) -> str:
        return await self.db.scalar(select(Subject.name).where(Subject.id == subject_id)) or ""

    async def _list(self, *where: ColumnElement[bool]) -> list[tuple[Group, str, int]]:
        query = (
            select(Group, Subject.name, func.count(GroupMember.student_id))
            .join(Subject, Subject.id == Group.subject_id)
            .outerjoin(GroupMember, GroupMember.group_id == Group.id)
            .where(*where)
            .group_by(Group.id, Subject.name)
            .order_by(Subject.name, Group.name, Group.id)
        )
        return [(group, subject, count) for group, subject, count in (await self.db.execute(query))]

    async def list_managed(
        self, teacher_id: int, subject_id: int | None
    ) -> list[tuple[Group, str, int]]:
        if subject_id is None:
            return await self._list(_managed(teacher_id))
        return await self._list(_managed(teacher_id), Group.subject_id == subject_id)

    async def list_in_subject(self, subject_id: int) -> list[tuple[Group, str, int]]:
        return await self._list(Group.subject_id == subject_id)

    async def managed(self, teacher_id: int, group_ids: Collection[int]) -> Sequence[Group]:
        result = await self.db.scalars(
            select(Group).where(_managed(teacher_id), Group.id.in_(group_ids))
        )
        return result.all()

    async def members(self, group_id: int) -> Sequence[User]:
        result = await self.db.scalars(
            select(User)
            .join(GroupMember, GroupMember.student_id == User.id)
            .where(GroupMember.group_id == group_id)
            .order_by(User.username, User.id)
        )
        return result.all()

    async def existing_students(self, student_ids: Collection[int]) -> set[int]:
        result = await self.db.scalars(
            select(User.id).where(User.id.in_(student_ids), User.role == Role.STUDENT)
        )
        return set(result.all())

    async def add_members(self, group_id: int, student_ids: Collection[int]) -> None:
        if not student_ids:
            return
        await self.db.execute(
            insert(GroupMember)
            .values([{"group_id": group_id, "student_id": sid} for sid in student_ids])
            .on_conflict_do_nothing()
        )

    async def remove_member(self, group_id: int, student_id: int) -> None:
        await self.db.execute(
            delete(GroupMember).where(
                GroupMember.group_id == group_id, GroupMember.student_id == student_id
            )
        )

    async def groups_of(
        self, teacher_id: int, student_ids: Collection[int]
    ) -> dict[int, list[GroupRef]]:
        rows = await self.db.execute(
            select(GroupMember.student_id, Group.id, Group.name, Subject.id, Subject.name)
            .join(Group, Group.id == GroupMember.group_id)
            .join(Subject, Subject.id == Group.subject_id)
            .where(_managed(teacher_id), GroupMember.student_id.in_(student_ids))
            .order_by(Subject.name, Group.name, Group.id)
        )
        grouped: dict[int, list[GroupRef]] = {}
        for student_id, group_id, name, subject_id, subject_name in rows.all():
            grouped.setdefault(student_id, []).append(
                GroupRef(id=group_id, name=name, subject_id=subject_id, subject_name=subject_name)
            )
        return grouped
