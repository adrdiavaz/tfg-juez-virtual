from app.modules.auth.service import AuthService
from app.modules.student.csv_import import parse_students_csv
from app.modules.student.exceptions import CsvInvalid, StudentNotFound
from app.modules.student.schemas import (
    CsvError,
    ImportSummary,
    StudentIn,
    StudentOut,
    StudentPage,
)
from app.modules.user.exceptions import EmailTaken, IdentifierTaken
from app.modules.user.models import AccountStatus, Role, User
from app.modules.user.repository import UserRepository
from app.modules.user.service import AccountService


class StudentService(AccountService):
    role = Role.STUDENT
    not_found = StudentNotFound

    def __init__(self, users: UserRepository, auth: AuthService, teacher: User) -> None:
        super().__init__(users, auth)
        self.teacher = teacher

    async def _get(self, user_id: int) -> User:
        user = await super()._get(user_id)
        if user.registered_by_id != self.teacher.id:
            raise self.not_found()
        return user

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

    async def register(self, data: StudentIn) -> tuple[User, bool | None, bool]:
        existing = await self._resolve(data)
        if existing:
            return existing, None, True
        user = self._build(data, self.teacher)
        await self.users.add(user)
        return user, await self.auth.send_activation(user), False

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
    ) -> StudentPage:
        users, total = await self._search(
            page=page,
            page_size=page_size,
            search=search,
            status=status,
            registered_by_id=self.teacher.id,
        )
        return StudentPage(
            items=[StudentOut.model_validate(user) for user in users],
            total=total,
            page=page,
            page_size=page_size,
        )
