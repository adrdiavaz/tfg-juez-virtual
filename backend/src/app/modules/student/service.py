from app.modules.auth.service import AuthService
from app.modules.group.exceptions import GroupNotFound
from app.modules.group.models import Group
from app.modules.group.repository import GroupRepository, in_group
from app.modules.student.csv_import import parse_students_csv
from app.modules.student.exceptions import CsvInvalid, StudentNotFound
from app.modules.student.schemas import (
    CsvError,
    ImportSummary,
    StudentIn,
    StudentOut,
    StudentPage,
    StudentRegisterIn,
)
from app.modules.user.exceptions import EmailTaken, IdentifierTaken
from app.modules.user.models import AccountStatus, Role, User
from app.modules.user.repository import UserRepository
from app.modules.user.service import AccountService


class StudentService(AccountService):
    role = Role.STUDENT
    not_found = StudentNotFound

    def __init__(
        self, users: UserRepository, groups: GroupRepository, auth: AuthService, teacher: User
    ) -> None:
        super().__init__(users, auth)
        self.groups = groups
        self.teacher = teacher

    async def _managed_groups(self, group_ids: list[int]) -> list[Group]:
        ids = set(group_ids)
        groups = list(await self.groups.managed(self.teacher.id, ids))
        if len(groups) != len(ids):
            raise GroupNotFound()
        return groups

    async def _resolve(self, data: StudentIn) -> User | None:
        by_identifier = await self.users.get_by_credential(data.identifier)
        by_email = await self.users.get_by_credential(data.email)
        if by_identifier and by_email and by_identifier.id == by_email.id:
            if by_identifier.role is Role.STUDENT:
                return by_identifier
        if by_identifier:
            raise IdentifierTaken()
        if by_email:
            raise EmailTaken()
        return None

    async def register(self, data: StudentRegisterIn) -> tuple[User, bool | None, bool]:
        groups = await self._managed_groups(data.group_ids)
        existing = await self._resolve(data)
        if existing:
            user, invitation_sent = existing, None
        else:
            user = self._build(data, self.teacher)
            await self.users.add(user)
            invitation_sent = await self.auth.send_activation(user)
        for group in groups:
            await self.groups.add_members(group.id, [user.id])
        return user, invitation_sent, existing is not None

    async def import_csv(self, content: bytes) -> ImportSummary:
        rows, errors = parse_students_csv(content)
        plan: list[tuple[StudentIn, User | None]] = []
        for row, data in rows:
            try:
                plan.append((data, await self._resolve(data)))
            except (IdentifierTaken, EmailTaken) as error:
                field = "identifier" if isinstance(error, IdentifierTaken) else "email"
                errors.append(
                    CsvError(
                        row=row,
                        field=field,
                        code=f"{field}_taken",
                        identifier=data.identifier,
                        email=data.email,
                    )
                )
        if errors:
            raise CsvInvalid(errors)

        summary = ImportSummary(created=[], existing=[], invitation_not_sent=[])
        for data, existing in plan:
            if existing:
                summary.existing.append(StudentOut.model_validate(existing))
                continue
            user = self._build(data, self.teacher)
            await self.users.add(user)
            student = StudentOut.model_validate(user)
            summary.created.append(student)
            if not await self.auth.send_activation(user):
                summary.invitation_not_sent.append(student)
        return summary

    async def list(
        self,
        *,
        page: int,
        page_size: int,
        search: str | None,
        status: AccountStatus | None,
        group_id: int | None = None,
    ) -> StudentPage:
        scope = None
        if group_id is not None:
            await self._managed_groups([group_id])
            scope = in_group(group_id)
        users, total = await self._search(
            page=page, page_size=page_size, search=search, status=status, scope=scope
        )
        groups = await self.groups.groups_of(self.teacher.id, [user.id for user in users])
        return StudentPage(
            items=[
                StudentOut.model_validate(user).model_copy(
                    update={"groups": groups.get(user.id, [])}
                )
                for user in users
            ],
            total=total,
            page=page,
            page_size=page_size,
        )
