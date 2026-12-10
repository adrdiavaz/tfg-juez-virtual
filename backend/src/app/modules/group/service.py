from collections.abc import Collection

from sqlalchemy.exc import IntegrityError

from app.modules.group.exceptions import GroupNameTaken, GroupNotFound
from app.modules.group.models import Group
from app.modules.group.repository import GroupRepository
from app.modules.group.schemas import GroupDetail, GroupIn, GroupOut
from app.modules.student.exceptions import StudentNotFound
from app.modules.subject.exceptions import SubjectNotFound
from app.modules.subject.repository import SubjectRepository
from app.modules.user.models import User
from app.modules.user.schemas import AccountOut


class GroupService:
    def __init__(self, groups: GroupRepository, subjects: SubjectRepository, teacher: User) -> None:
        self.groups = groups
        self.subjects = subjects
        self.teacher = teacher

    async def _get(self, group_id: int) -> Group:
        group = await self.groups.get(group_id)
        if group is None or not await self.subjects.is_managed_by(
            group.subject_id, self.teacher.id
        ):
            raise GroupNotFound()
        return group

    async def _out(self, group: Group, member_count: int) -> GroupOut:
        return GroupOut(
            id=group.id,
            name=group.name,
            subject_id=group.subject_id,
            subject_name=await self.groups.subject_name(group.subject_id),
            member_count=member_count,
        )

    async def _detail(self, group: Group) -> GroupDetail:
        members = await self.groups.members(group.id)
        out = await self._out(group, len(members))
        return GroupDetail(
            **out.model_dump(), members=[AccountOut.model_validate(member) for member in members]
        )

    async def list(self, subject_id: int | None) -> list[GroupOut]:
        rows = await self.groups.list_managed(self.teacher.id, subject_id)
        return [
            GroupOut(
                id=group.id,
                name=group.name,
                subject_id=group.subject_id,
                subject_name=subject,
                member_count=n,
            )
            for group, subject, n in rows
        ]

    async def create(self, data: GroupIn) -> GroupOut:
        if not await self.subjects.is_managed_by(data.subject_id, self.teacher.id):
            raise SubjectNotFound()
        group = Group(name=data.name, subject_id=data.subject_id)
        try:
            await self.groups.add(group)
        except IntegrityError:
            raise GroupNameTaken() from None
        return await self._out(group, 0)

    async def get(self, group_id: int) -> GroupDetail:
        return await self._detail(await self._get(group_id))

    async def add_members(self, group_id: int, student_ids: Collection[int]) -> GroupDetail:
        group = await self._get(group_id)
        ids = set(student_ids)
        if await self.groups.existing_students(ids) != ids:
            raise StudentNotFound()
        await self.groups.add_members(group.id, ids)
        return await self._detail(group)

    async def remove_member(self, group_id: int, student_id: int) -> None:
        group = await self._get(group_id)
        await self.groups.remove_member(group.id, student_id)
