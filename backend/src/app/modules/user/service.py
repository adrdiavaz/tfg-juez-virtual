from collections.abc import Sequence
from typing import ClassVar

from sqlalchemy import ColumnElement

from app.modules.auth.service import AuthService
from app.modules.user.exceptions import (
    AccountNotFound,
    EmailTaken,
    IdentifierTaken,
    InvalidStatus,
)
from app.modules.user.models import AccountStatus, Role, User
from app.modules.user.repository import UserRepository
from app.modules.user.schemas import AccountIn


class AccountService:
    role: ClassVar[Role]
    not_found: ClassVar[type[AccountNotFound]]

    def __init__(self, users: UserRepository, auth: AuthService) -> None:
        self.users = users
        self.auth = auth

    async def _get(self, user_id: int) -> User:
        user = await self.users.get(user_id)
        if user is None or user.role is not self.role:
            raise self.not_found()
        return user

    async def _check_free(self, data: AccountIn, exclude_id: int | None = None) -> None:
        if await self.users.credential_taken(data.identifier, exclude_id):
            raise IdentifierTaken()
        if await self.users.credential_taken(data.email, exclude_id):
            raise EmailTaken()

    def _build(self, data: AccountIn, registered_by: User) -> User:
        return User(
            identifier=data.identifier,
            username=data.identifier,
            email=data.email,
            first_name=data.first_name,
            last_name=data.last_name,
            role=self.role,
            status=AccountStatus.PENDING,
            registered_by_id=registered_by.id,
        )

    async def _search(
        self,
        *,
        page: int,
        page_size: int,
        search: str | None,
        status: AccountStatus | None,
        scope: ColumnElement[bool] | None = None,
    ) -> tuple[Sequence[User], int]:
        return await self.users.search_by_role(
            self.role,
            search=search.strip() if search else None,
            status=status,
            scope=scope,
            limit=page_size,
            offset=(page - 1) * page_size,
        )

    async def create(self, data: AccountIn, registered_by: User) -> tuple[User, bool]:
        await self._check_free(data)
        user = self._build(data, registered_by)
        await self.users.add(user)
        return user, await self.auth.send_activation(user)

    async def update(self, user_id: int, data: AccountIn) -> tuple[User, bool | None]:
        user = await self._get(user_id)
        await self._check_free(data, exclude_id=user.id)
        email_changed = user.email != data.email.lower()
        user.identifier = user.username = data.identifier
        user.email = data.email
        user.first_name = data.first_name
        user.last_name = data.last_name
        if email_changed and user.status is AccountStatus.PENDING:
            return user, await self.auth.send_activation(user)
        return user, None

    async def resend_invitation(self, user_id: int) -> bool:
        user = await self._get(user_id)
        if user.status is not AccountStatus.PENDING:
            raise InvalidStatus()
        return await self.auth.send_activation(user)
