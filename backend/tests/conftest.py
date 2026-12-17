import uuid
from collections.abc import AsyncGenerator, Awaitable, Callable
from datetime import datetime

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.db.database import DATABASE_URL, get_session
from app.integrations.email.sender import get_email_sender
from app.main import app
from app.modules.activity.models import (
    DEFAULT_MEMORY_LIMIT_MB,
    DEFAULT_TIME_LIMIT_SECONDS,
    Activity,
    ActivityCollaborator,
    ActivityGroup,
    ActivityModality,
    ActivityMode,
    ProgrammingLanguage,
)
from app.modules.auth.security import hash_password
from app.modules.group.models import Group
from app.modules.subject.models import Subject, SubjectTeacher
from app.modules.user.models import AccountStatus, Role, User

PASSWORD = "correct-horse"

MakeUser = Callable[..., Awaitable[User]]
MakeOwnStudent = Callable[..., Awaitable[User]]
MakeSubject = Callable[..., Awaitable[Subject]]
MakeActivity = Callable[..., Awaitable[Activity]]


@pytest.fixture
async def db() -> AsyncGenerator[AsyncSession]:
    """Every test runs inside a transaction that is rolled back at the end."""
    engine = create_async_engine(DATABASE_URL, poolclass=NullPool)
    async with engine.connect() as conn:
        transaction = await conn.begin()
        session = AsyncSession(
            bind=conn, expire_on_commit=False, join_transaction_mode="create_savepoint"
        )
        yield session
        await session.close()
        await transaction.rollback()
    await engine.dispose()


class FakeEmailSender:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str, str]] = []
        self.fail = False

    async def send(self, to: str, subject: str, body: str) -> None:
        if self.fail:
            raise ConnectionError("smtp down")
        self.sent.append((to, subject, body))

    def last_token(self) -> str:
        return self.sent[-1][2].split("token=")[1].split()[0]


@pytest.fixture
def mail() -> FakeEmailSender:
    return FakeEmailSender()


@pytest.fixture
async def client(db: AsyncSession, mail: FakeEmailSender) -> AsyncGenerator[AsyncClient]:
    async def override() -> AsyncGenerator[AsyncSession]:
        yield db

    app.dependency_overrides[get_session] = override
    app.dependency_overrides[get_email_sender] = lambda: mail
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def make_user(db: AsyncSession) -> MakeUser:
    async def factory(
        role: Role = Role.STUDENT,
        status: AccountStatus = AccountStatus.ACTIVE,
        password: str | None = PASSWORD,
    ) -> User:
        suffix = uuid.uuid4().hex[:8]
        user = User(
            identifier=f"id-{suffix}",
            username=f"user-{suffix}",
            email=f"{suffix}@example.com",
            first_name="Test",
            last_name="User",
            password_hash=hash_password(password) if password else None,
            role=role,
            status=status,
        )
        db.add(user)
        await db.flush()
        return user

    return factory


async def login(client: AsyncClient, user: User) -> None:
    await client.post("/auth/login", json={"credential": user.username, "password": PASSWORD})


@pytest.fixture
async def teacher(client: AsyncClient, make_user: MakeUser) -> User:
    user = await make_user(role=Role.TEACHER)
    await login(client, user)
    return user


@pytest.fixture
def own_student(teacher: User, make_user: MakeUser) -> MakeOwnStudent:
    async def factory(status: AccountStatus = AccountStatus.ACTIVE) -> User:
        password = None if status is AccountStatus.PENDING else PASSWORD
        student = await make_user(role=Role.STUDENT, status=status, password=password)
        student.registered_by_id = teacher.id
        return student

    return factory


@pytest.fixture
def make_subject(db: AsyncSession) -> MakeSubject:
    async def factory(*teachers: User) -> Subject:
        subject = Subject(name=f"asignatura-{uuid.uuid4().hex[:8]}")
        db.add(subject)
        await db.flush()
        db.add_all(SubjectTeacher(subject_id=subject.id, teacher_id=t.id) for t in teachers)
        await db.flush()
        return subject

    return factory


@pytest.fixture
async def subject(teacher: User, make_subject: MakeSubject) -> Subject:
    return await make_subject(teacher)


@pytest.fixture
def make_activity(db: AsyncSession, make_subject: MakeSubject) -> MakeActivity:
    async def factory(
        owner: User,
        *,
        subject: Subject | None = None,
        groups: list[Group] | None = None,
        title: str | None = None,
        statement: str = "Enunciado de prueba.",
        mode: ActivityMode = ActivityMode.STUDY,
        modality: ActivityModality = ActivityModality.INDIVIDUAL,
        language: ProgrammingLanguage = ProgrammingLanguage.PYTHON,
        time_limit_seconds: int = DEFAULT_TIME_LIMIT_SECONDS,
        memory_limit_mb: int = DEFAULT_MEMORY_LIMIT_MB,
        opens_at: datetime | None = None,
        closes_at: datetime | None = None,
        submission_count: int = 0,
        retired_at: datetime | None = None,
        collaborators: list[User] | None = None,
    ) -> Activity:
        target_subject = subject or await make_subject(owner)
        activity = Activity(
            title=title or f"actividad-{uuid.uuid4().hex[:8]}",
            statement=statement,
            subject_id=target_subject.id,
            mode=mode,
            modality=modality,
            language=language,
            time_limit_seconds=time_limit_seconds,
            memory_limit_mb=memory_limit_mb,
            opens_at=opens_at,
            closes_at=closes_at,
            owner_id=owner.id,
            submission_count=submission_count,
            retired_at=retired_at,
        )
        db.add(activity)
        await db.flush()
        if groups:
            db.add_all(ActivityGroup(activity_id=activity.id, group_id=g.id) for g in groups)
        if collaborators:
            db.add_all(
                ActivityCollaborator(activity_id=activity.id, teacher_id=c.id)
                for c in collaborators
            )
        if groups or collaborators:
            await db.flush()
        await db.refresh(activity)
        return activity

    return factory
