from collections.abc import Awaitable, Callable
from typing import Any

import pytest
from httpx import AsyncClient, Response

from app.modules.user.models import AccountStatus, Role, User
from tests.conftest import PASSWORD, FakeEmailSender, MakeUser

NEW = {
    "first_name": "Ana",
    "last_name": "Pérez",
    "identifier": "ana.perez",
    "email": "ana@example.com",
}

HEADER = "identificador,nombre,apellidos,correo"

MakeOwnStudent = Callable[..., Awaitable[User]]


@pytest.fixture
async def teacher(client: AsyncClient, make_user: MakeUser) -> User:
    user = await make_user(role=Role.TEACHER)
    await client.post("/auth/login", json={"credential": user.username, "password": PASSWORD})
    return user


@pytest.fixture
def own_student(teacher: User, make_user: MakeUser) -> MakeOwnStudent:
    async def factory(status: AccountStatus = AccountStatus.ACTIVE) -> User:
        password = None if status is AccountStatus.PENDING else PASSWORD
        student = await make_user(role=Role.STUDENT, status=status, password=password)
        student.registered_by_id = teacher.id
        return student

    return factory


async def register(client: AsyncClient, **overrides: str) -> Response:
    return await client.post("/students", json={**NEW, **overrides})


async def upload(client: AsyncClient, content: str | bytes) -> Response:
    data = content.encode() if isinstance(content, str) else content
    return await client.post("/students/import", files={"file": ("alumnos.csv", data, "text/csv")})


async def listing(client: AsyncClient, **params: str | int) -> dict[str, Any]:
    response = await client.get("/students", params=params)
    assert response.status_code == 200
    return response.json()


def code(response: Response) -> str:
    return response.json()["detail"]["code"]


def csv_errors(response: Response) -> list[tuple[int | None, str | None, str]]:
    assert response.status_code == 400
    assert code(response) == "invalid_csv"
    return [(e["row"], e["field"], e["code"]) for e in response.json()["detail"]["errors"]]


# --- Authorization -------------------------------------------------------------------------


@pytest.mark.parametrize("role", [Role.ADMIN, Role.STUDENT])
async def test_only_teachers_reach_student_routes(
    client: AsyncClient, make_user: MakeUser, role: Role
) -> None:
    user = await make_user(role=role)
    await client.post("/auth/login", json={"credential": user.username, "password": PASSWORD})

    responses = [
        await client.get("/students"),
        await register(client),
        await upload(client, f"{HEADER}\nuvus1,Ana,Pérez,ana@example.com"),
        await client.patch("/students/1", json=NEW),
        await client.post("/students/1/invitation"),
    ]

    assert {r.status_code for r in responses} == {403}


async def test_student_routes_require_a_session(client: AsyncClient) -> None:
    response = await client.get("/students")

    assert response.status_code == 401
    assert code(response) == "not_authenticated"


# --- Registration --------------------------------------------------------------------------


@pytest.mark.usefixtures("teacher")
async def test_register_leaves_account_pending_and_sends_invitation(
    client: AsyncClient, mail: FakeEmailSender
) -> None:
    response = await register(client)

    assert response.status_code == 201
    body = response.json()
    assert (body["existing"], body["invitation_sent"]) == (False, True)
    assert body["student"]["status"] == "pending"
    assert mail.sent[-1][0] == NEW["email"]
    assert [s["identifier"] for s in (await listing(client))["items"]] == ["ana.perez"]
    login = await client.post("/auth/login", json={"credential": "ana.perez", "password": "x"})
    assert code(login) == "account_pending"


@pytest.mark.usefixtures("teacher")
async def test_register_keeps_account_when_email_fails(
    client: AsyncClient, mail: FakeEmailSender
) -> None:
    mail.fail = True

    response = await register(client)

    assert response.status_code == 201
    assert response.json()["invitation_sent"] is False
    assert (await listing(client))["total"] == 1


@pytest.mark.usefixtures("teacher")
async def test_register_returns_an_existing_student_without_touching_it(
    client: AsyncClient, make_user: MakeUser, mail: FakeEmailSender
) -> None:
    student = await make_user(role=Role.STUDENT)

    response = await register(client, identifier=student.identifier, email=student.email.upper())

    assert response.status_code == 200
    body = response.json()
    assert (body["existing"], body["invitation_sent"]) == (True, None)
    assert body["student"]["id"] == student.id
    assert body["student"]["first_name"] == "Test"
    assert mail.sent == []


@pytest.mark.usefixtures("teacher")
@pytest.mark.parametrize("key", ["identifier", "email"])
async def test_register_does_not_reveal_a_student_matched_by_one_datum(
    client: AsyncClient, make_user: MakeUser, mail: FakeEmailSender, key: str
) -> None:
    student = await make_user(role=Role.STUDENT)

    response = await register(client, **{key: getattr(student, key)})

    assert (response.status_code, code(response)) == (409, f"{key}_taken")
    assert student.email not in response.text
    assert mail.sent == []


@pytest.mark.usefixtures("teacher")
@pytest.mark.parametrize("role", [Role.ADMIN, Role.TEACHER])
@pytest.mark.parametrize("field", ["identifier", "username", "email"])
async def test_register_rejects_data_of_an_account_with_another_role(
    client: AsyncClient, make_user: MakeUser, mail: FakeEmailSender, role: Role, field: str
) -> None:
    other = await make_user(role=role)
    key = "email" if field == "email" else "identifier"

    response = await register(client, **{key: getattr(other, field)})

    assert response.status_code == 409
    assert code(response) == f"{key}_taken"
    assert mail.sent == []
    assert (await listing(client))["total"] == 0


@pytest.mark.usefixtures("teacher")
async def test_register_rejects_identifier_and_email_of_two_different_students(
    client: AsyncClient, make_user: MakeUser
) -> None:
    first = await make_user(role=Role.STUDENT)
    second = await make_user(role=Role.STUDENT)

    response = await register(client, identifier=first.identifier, email=second.email)

    assert (response.status_code, code(response)) == (409, "identifier_taken")


@pytest.mark.usefixtures("teacher")
async def test_register_rejects_invalid_data(client: AsyncClient) -> None:
    assert (await register(client, email="not-an-email")).status_code == 422
    assert (await register(client, first_name="   ")).status_code == 422


# --- Listing -------------------------------------------------------------------------------


async def test_list_only_returns_students_registered_by_the_teacher(
    client: AsyncClient, teacher: User, own_student: MakeOwnStudent, make_user: MakeUser
) -> None:
    mine = await own_student()
    foreign = await make_user(role=Role.STUDENT)
    foreign.registered_by_id = (await make_user(role=Role.TEACHER)).id
    await make_user(role=Role.STUDENT)  # nobody registered it

    body = await listing(client)

    assert [s["id"] for s in body["items"]] == [mine.id]
    assert (await listing(client, search=foreign.email))["total"] == 0


async def test_list_filters_by_status_and_search_and_paginates(
    client: AsyncClient, own_student: MakeOwnStudent
) -> None:
    pending = await own_student(AccountStatus.PENDING)
    active = [await own_student() for _ in range(2)]

    assert [s["id"] for s in (await listing(client, status="pending"))["items"]] == [pending.id]
    assert (await listing(client, search=active[0].email))["total"] == 1
    page = await listing(client, page=2, page_size=2)
    assert (page["total"], len(page["items"]), page["page"]) == (3, 1, 2)


async def test_list_rejects_invalid_parameters(client: AsyncClient, teacher: User) -> None:
    for params in ({"page": 0}, {"page_size": 101}, {"status": "unknown"}):
        assert (await client.get("/students", params=params)).status_code == 422


# --- Editing -------------------------------------------------------------------------------


async def test_update_changes_data_and_allows_keeping_own_identifier(
    client: AsyncClient, own_student: MakeOwnStudent
) -> None:
    student = await own_student()

    response = await client.patch(
        f"/students/{student.id}", json={**NEW, "identifier": student.username}
    )

    assert response.status_code == 200
    assert response.json()["student"]["first_name"] == "Ana"
    assert response.json()["student"]["email"] == "ana@example.com"
    assert response.json()["invitation_sent"] is None


async def test_update_rejects_data_of_another_account(
    client: AsyncClient, own_student: MakeOwnStudent, make_user: MakeUser
) -> None:
    student = await own_student()
    other = await make_user()

    taken_id = await client.patch(
        f"/students/{student.id}", json={**NEW, "identifier": other.username}
    )
    taken_email = await client.patch(f"/students/{student.id}", json={**NEW, "email": other.email})

    assert (taken_id.status_code, code(taken_id)) == (409, "identifier_taken")
    assert (taken_email.status_code, code(taken_email)) == (409, "email_taken")


async def test_changing_the_email_of_a_pending_student_sends_a_new_invitation(
    client: AsyncClient, own_student: MakeOwnStudent, mail: FakeEmailSender
) -> None:
    student = await own_student(AccountStatus.PENDING)

    response = await client.patch(f"/students/{student.id}", json={**NEW, "identifier": "x1"})

    assert response.json()["invitation_sent"] is True
    assert mail.sent[-1][0] == NEW["email"]


async def test_a_teacher_cannot_manage_accounts_that_are_not_their_students(
    client: AsyncClient, teacher: User, make_user: MakeUser
) -> None:
    other_teacher = await make_user(role=Role.TEACHER)
    foreign = await make_user(role=Role.STUDENT, status=AccountStatus.PENDING)
    foreign.registered_by_id = other_teacher.id
    unowned = await make_user(role=Role.STUDENT, status=AccountStatus.PENDING)

    for target in (foreign, unowned, other_teacher):
        patch = await client.patch(f"/students/{target.id}", json=NEW)
        resend = await client.post(f"/students/{target.id}/invitation")
        assert (patch.status_code, code(patch)) == (404, "student_not_found")
        assert (resend.status_code, code(resend)) == (404, "student_not_found")
    assert (await client.patch("/students/999999", json=NEW)).status_code == 404


# --- Invitation ----------------------------------------------------------------------------


async def test_resend_invitation_of_a_pending_student(
    client: AsyncClient, own_student: MakeOwnStudent, mail: FakeEmailSender
) -> None:
    student = await own_student(AccountStatus.PENDING)

    response = await client.post(f"/students/{student.id}/invitation")

    assert (response.status_code, response.json()) == (200, {"invitation_sent": True})
    assert mail.sent[-1][0] == student.email


async def test_resend_invitation_reports_a_failed_delivery(
    client: AsyncClient, own_student: MakeOwnStudent, mail: FakeEmailSender
) -> None:
    student = await own_student(AccountStatus.PENDING)
    mail.fail = True

    response = await client.post(f"/students/{student.id}/invitation")

    assert response.json() == {"invitation_sent": False}


async def test_resend_invitation_only_for_pending_accounts(
    client: AsyncClient, own_student: MakeOwnStudent
) -> None:
    student = await own_student(AccountStatus.ACTIVE)

    response = await client.post(f"/students/{student.id}/invitation")

    assert (response.status_code, code(response)) == (409, "invalid_status")


# --- CSV import ----------------------------------------------------------------------------


@pytest.mark.usefixtures("teacher")
async def test_import_creates_new_accounts_and_summarises_existing_ones(
    client: AsyncClient, make_user: MakeUser, mail: FakeEmailSender
) -> None:
    existing = await make_user(role=Role.STUDENT)
    content = (
        f"{HEADER}\n"
        "uvus1,Ana,Pérez,ana@example.com\n"
        f"{existing.identifier},Otro,Nombre,{existing.email}\n"
        "uvus3,Luis,Gil,luis@example.com\n"
    )

    response = await upload(client, content)

    assert response.status_code == 200
    body = response.json()
    assert [s["identifier"] for s in body["created"]] == ["uvus1", "uvus3"]
    assert [s["id"] for s in body["existing"]] == [existing.id]
    assert body["existing"][0]["first_name"] == "Test"
    assert body["invitation_not_sent"] == []
    assert {s["status"] for s in body["created"]} == {"pending"}
    assert [m[0] for m in mail.sent] == ["ana@example.com", "luis@example.com"]
    assert (await listing(client))["total"] == 2


@pytest.mark.usefixtures("teacher")
async def test_import_accepts_semicolons_and_bom(client: AsyncClient) -> None:
    response = await upload(
        client, "﻿Identificador;Nombre;Apellidos;Correo\nuvus1;Ana;Pérez;ana@example.com\n"
    )

    assert response.status_code == 200
    assert len(response.json()["created"]) == 1


@pytest.mark.usefixtures("teacher")
async def test_import_creates_accounts_even_if_invitations_fail(
    client: AsyncClient, mail: FakeEmailSender
) -> None:
    mail.fail = True

    response = await upload(
        client, f"{HEADER}\nuvus1,Ana,Pérez,ana@example.com\nuvus2,Luis,Gil,luis@example.com\n"
    )

    body = response.json()
    assert response.status_code == 200
    assert len(body["created"]) == 2
    assert [s["identifier"] for s in body["invitation_not_sent"]] == ["uvus1", "uvus2"]
    assert (await listing(client))["total"] == 2


@pytest.mark.usefixtures("teacher")
async def test_import_rejects_the_whole_file_and_lists_every_error(
    client: AsyncClient, make_user: MakeUser, mail: FakeEmailSender
) -> None:
    teacher_account = await make_user(role=Role.TEACHER)
    admin_account = await make_user(role=Role.ADMIN)
    student = await make_user(role=Role.STUDENT)
    content = (
        f"{HEADER}\n"
        "uvus1,Ana,Pérez,ana@example.com\n"  # 2: valid
        "uvus2,Luis,Gil,not-an-email\n"  # 3: invalid email
        f"{teacher_account.identifier},Eva,Gil,eva@example.com\n"  # 4: teacher's identifier
        f"uvus4,Eva,Gil,{admin_account.email}\n"  # 5: admin's email
        "uvus1,Eva,Gil,otra@example.com\n"  # 6: duplicated in the file
        f"{student.identifier},Eva,Gil,otra2@example.com\n"  # 7: student matched by identifier only
    )

    response = await upload(client, content)

    assert csv_errors(response) == [
        (3, "email", "invalid_email"),
        (4, "identifier", "identifier_taken"),
        (5, "email", "email_taken"),
        (6, "identifier", "duplicate_in_file"),
        (7, "identifier", "identifier_taken"),
    ]
    taken = response.json()["detail"]["errors"][1]
    assert (taken["identifier"], taken["email"]) == (
        teacher_account.identifier,
        "eva@example.com",
    )
    assert mail.sent == []
    assert (await listing(client))["total"] == 0


@pytest.mark.usefixtures("teacher")
@pytest.mark.parametrize(
    ("content", "expected"),
    [
        ("identificador,nombre\nuvus1,Ana", "bad_header"),
        (HEADER + "\n", "empty"),
        (b"\xff\xfe\x00", "not_utf8"),
    ],
)
async def test_import_rejects_an_invalid_file(
    client: AsyncClient, content: str | bytes, expected: str
) -> None:
    response = await upload(client, content)

    assert csv_errors(response) == [(None, None, expected)]
