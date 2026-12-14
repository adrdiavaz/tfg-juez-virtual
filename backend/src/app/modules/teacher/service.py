from app.modules.teacher.exceptions import TeacherNotFound
from app.modules.teacher.schemas import TeacherOut, TeacherPage
from app.modules.user.exceptions import InvalidStatus
from app.modules.user.models import AccountStatus, Role, User
from app.modules.user.service import AccountService


class TeacherService(AccountService):
    role = Role.TEACHER
    not_found = TeacherNotFound

    async def deactivate(self, teacher_id: int) -> User:
        user = await self._get(teacher_id)
        try:
            user.deactivate()
        except ValueError as error:
            raise InvalidStatus() from error
        await self.auth.sessions.delete_user_sessions(user.id)
        return user

    async def reactivate(self, teacher_id: int) -> User:
        user = await self._get(teacher_id)
        try:
            user.reactivate()
        except ValueError as error:
            raise InvalidStatus() from error
        return user

    async def list(
        self, *, page: int, page_size: int, search: str | None, status: AccountStatus | None
    ) -> TeacherPage:
        users, total = await self._search(
            page=page, page_size=page_size, search=search, status=status
        )
        return TeacherPage(
            items=[TeacherOut.model_validate(user) for user in users],
            total=total,
            page=page,
            page_size=page_size,
        )
