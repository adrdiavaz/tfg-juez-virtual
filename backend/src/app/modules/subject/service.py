from collections.abc import Sequence

from sqlalchemy.exc import IntegrityError

from app.modules.activity.repository import ActivityRepository
from app.modules.subject.exceptions import (
    SubjectHasActivities,
    SubjectNameTaken,
    SubjectNeedsTeacher,
    SubjectNotFound,
)
from app.modules.subject.models import Subject
from app.modules.subject.repository import SubjectRepository
from app.modules.subject.schemas import SubjectIn, SubjectOut
from app.modules.teacher.exceptions import TeacherNotFound
from app.modules.user.models import AccountStatus, Role, User
from app.modules.user.repository import UserRepository
from app.modules.user.schemas import AccountOut


class SubjectService:
    def __init__(
        self,
        subjects: SubjectRepository,
        users: UserRepository,
        activities: ActivityRepository,
        teacher: User,
    ) -> None:
        self.subjects = subjects
        self.users = users
        self.activities = activities
        self.teacher = teacher

    async def _get(self, subject_id: int) -> Subject:
        subject = await self.subjects.get(subject_id)
        if subject is None or not await self.subjects.is_managed_by(subject_id, self.teacher.id):
            raise SubjectNotFound()
        return subject

    async def _outs(self, subjects: Sequence[Subject]) -> list[SubjectOut]:
        ids = [s.id for s in subjects]
        teachers = await self.subjects.teachers(ids)
        counts = await self.subjects.counts(ids)
        return [
            SubjectOut(
                id=s.id,
                name=s.name,
                teachers=[AccountOut.model_validate(t) for t in teachers.get(s.id, [])],
                group_count=counts.get(s.id, (0, 0))[0],
                student_count=counts.get(s.id, (0, 0))[1],
            )
            for s in subjects
        ]

    async def list(self) -> list[SubjectOut]:
        return await self._outs(await self.subjects.managed_by(self.teacher.id))

    async def create(self, data: SubjectIn) -> SubjectOut:
        subject = Subject(name=data.name)
        try:
            await self.subjects.add(subject, self.teacher.id)
        except IntegrityError:
            raise SubjectNameTaken() from None
        return (await self._outs([subject]))[0]

    async def rename(self, subject_id: int, data: SubjectIn) -> SubjectOut:
        subject = await self._get(subject_id)
        try:
            await self.subjects.rename(subject, data.name)
        except IntegrityError:
            raise SubjectNameTaken() from None
        return (await self._outs([subject]))[0]

    async def delete(self, subject_id: int) -> None:
        subject = await self._get(subject_id)
        if await self.subjects.has_activities(subject.id):
            raise SubjectHasActivities()
        await self.subjects.delete(subject)

    async def candidates(self, search: str | None) -> Sequence[AccountOut]:
        users, _ = await self.users.search_by_role(
            Role.TEACHER, search=search.strip() if search else None, status=None, limit=20, offset=0
        )
        return [
            AccountOut.model_validate(u) for u in users if u.status is not AccountStatus.DISABLED
        ]

    async def add_teacher(self, subject_id: int, credential: str) -> SubjectOut:
        subject = await self._get(subject_id)
        user = await self.users.get_by_credential(credential)
        if user is None or user.role is not Role.TEACHER or user.status is AccountStatus.DISABLED:
            raise TeacherNotFound()
        await self.subjects.add_teacher(subject.id, user.id)
        await self.activities.drop_collaborations(user.id, subject.id)
        return (await self._outs([subject]))[0]

    async def remove_teacher(self, subject_id: int, teacher_id: int) -> None:
        subject = await self._get(subject_id)
        if await self.subjects.teacher_count(subject.id) <= 1:
            raise SubjectNeedsTeacher()
        await self.subjects.remove_teacher(subject.id, teacher_id)
