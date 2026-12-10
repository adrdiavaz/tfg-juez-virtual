from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.group.models import Group
from app.modules.subject.models import Subject
from app.modules.user.models import Role, User
from tests.conftest import MakeOwnStudent, MakeSubject, MakeUser, login


async def create(client: AsyncClient, subject_id: int, name: str = "mañana") -> Response:
    return await client.post("/groups", json={"name": name, "subject_id": subject_id})


async def add(client: AsyncClient, group_id: int, *student_ids: int) -> Response:
    return await client.post(f"/groups/{group_id}/members", json={"student_ids": student_ids})


async def listing(client: AsyncClient, **params: Any) -> list[dict[str, Any]]:
    response = await client.get("/groups", params=params)
    assert response.status_code == 200
    return response.json()


def code(response: Response) -> str:
    return response.json()["detail"]["code"]


async def foreign_group(db: AsyncSession, make_subject: MakeSubject) -> Group:
    group = Group(name="ajeno", subject_id=(await make_subject()).id)
    db.add(group)
    await db.flush()
    return group


@pytest.mark.parametrize("role", [Role.ADMIN, Role.STUDENT])
async def test_only_teachers_reach_group_routes(
    client: AsyncClient, make_user: MakeUser, role: Role
) -> None:
    await login(client, await make_user(role=role))

    responses = [
        await client.get("/groups"),
        await create(client, 1),
        await client.get("/groups/1"),
        await add(client, 1, 1),
        await client.delete("/groups/1/members/1"),
    ]

    assert {r.status_code for r in responses} == {403}


async def test_group_routes_require_a_session(client: AsyncClient) -> None:
    assert (await client.get("/groups")).status_code == 401


async def test_create_and_list_groups_ordered_by_subject_and_name_with_member_count(
    client: AsyncClient,
    subject: Subject,
    teacher: User,
    make_subject: MakeSubject,
    own_student: MakeOwnStudent,
) -> None:
    other = await make_subject(teacher)
    second = (await create(client, subject.id, "tarde")).json()
    first = (await create(client, subject.id, "  mañana  ")).json()
    await create(client, other.id, "mañana")
    await add(client, first["id"], (await own_student()).id, (await own_student()).id)

    assert first["name"] == "mañana"
    assert second["member_count"] == 0
    assert [
        (g["subject_name"], g["name"], g["member_count"]) for g in await listing(client)
    ] == sorted(
        [(subject.name, "mañana", 2), (subject.name, "tarde", 0), (other.name, "mañana", 0)]
    )
    only = await listing(client, subject_id=other.id)
    assert [(g["subject_id"], g["name"]) for g in only] == [(other.id, "mañana")]


@pytest.mark.parametrize("name", ["", "   ", "x" * 101])
async def test_create_rejects_an_invalid_name(
    client: AsyncClient, subject: Subject, name: str
) -> None:
    assert (await create(client, subject.id, name)).status_code == 422


async def test_a_name_is_unique_per_subject_not_across_subjects(
    client: AsyncClient, subject: Subject, teacher: User, make_subject: MakeSubject
) -> None:
    await create(client, subject.id)
    repeated = await create(client, subject.id)
    other = await make_subject(teacher)

    assert (repeated.status_code, code(repeated)) == (409, "group_name_taken")
    assert (await create(client, other.id)).status_code == 201


@pytest.mark.usefixtures("teacher")
async def test_create_requires_managing_the_subject(
    client: AsyncClient, make_subject: MakeSubject
) -> None:
    foreign = await make_subject()

    responses = [await create(client, foreign.id), await create(client, 999999)]

    assert [(r.status_code, code(r)) for r in responses] == [(404, "subject_not_found")] * 2


async def test_every_teacher_of_the_subject_manages_its_groups(
    client: AsyncClient, make_user: MakeUser, make_subject: MakeSubject, teacher: User
) -> None:
    colleague = await make_user(role=Role.TEACHER)
    shared = await make_subject(teacher, colleague)
    group_id = (await create(client, shared.id)).json()["id"]

    await login(client, colleague)

    assert [g["id"] for g in await listing(client)] == [group_id]
    assert (await client.get(f"/groups/{group_id}")).status_code == 200


async def test_add_members_is_idempotent_and_lists_them_by_username(
    client: AsyncClient, subject: Subject, own_student: MakeOwnStudent
) -> None:
    group_id = (await create(client, subject.id)).json()["id"]
    students = [await own_student(), await own_student()]

    await add(client, group_id, students[0].id)
    response = await add(client, group_id, students[0].id, students[1].id)

    assert response.status_code == 200
    body = response.json()
    assert (body["member_count"], body["subject_name"]) == (2, subject.name)
    assert [m["id"] for m in body["members"]] == sorted(
        (s.id for s in students), key=lambda i: next(s.username for s in students if s.id == i)
    )
    assert (await client.get(f"/groups/{group_id}")).json() == body


async def test_add_members_accepts_any_student_but_rejects_other_accounts(
    client: AsyncClient, subject: Subject, own_student: MakeOwnStudent, make_user: MakeUser
) -> None:
    group_id = (await create(client, subject.id)).json()["id"]
    unowned = await make_user(role=Role.STUDENT)
    teacher_account = await make_user(role=Role.TEACHER)

    for rejected in (teacher_account.id, 999999):
        response = await add(client, group_id, unowned.id, rejected)
        assert (response.status_code, code(response)) == (404, "student_not_found")
    assert (await client.get(f"/groups/{group_id}")).json()["member_count"] == 0
    assert (await add(client, group_id, unowned.id)).json()["member_count"] == 1
    assert (await add(client, group_id)).status_code == 422


async def test_remove_member_only_drops_the_membership(
    client: AsyncClient, subject: Subject, own_student: MakeOwnStudent
) -> None:
    group_id = (await create(client, subject.id)).json()["id"]
    student = await own_student()
    await add(client, group_id, student.id)

    removed = await client.delete(f"/groups/{group_id}/members/{student.id}")
    again = await client.delete(f"/groups/{group_id}/members/{student.id}")

    assert (removed.status_code, again.status_code) == (204, 204)
    assert (await client.get(f"/groups/{group_id}")).json()["member_count"] == 0
    students = (await client.get("/students", params={"search": student.identifier})).json()
    assert [s["id"] for s in students["items"]] == [student.id]


@pytest.mark.usefixtures("teacher")
async def test_a_teacher_cannot_see_or_change_the_groups_of_an_unmanaged_subject(
    client: AsyncClient, db: AsyncSession, make_subject: MakeSubject, own_student: MakeOwnStudent
) -> None:
    group = await foreign_group(db, make_subject)
    student = await own_student()

    responses = [
        await client.get(f"/groups/{group.id}"),
        await add(client, group.id, student.id),
        await client.delete(f"/groups/{group.id}/members/{student.id}"),
        await client.get("/groups/999999"),
    ]

    assert [(r.status_code, code(r)) for r in responses] == [(404, "group_not_found")] * 4
    assert await listing(client) == []


async def test_deleting_the_subject_removes_its_groups_and_memberships(
    client: AsyncClient, db: AsyncSession, subject: Subject, own_student: MakeOwnStudent
) -> None:
    group_id = (await create(client, subject.id)).json()["id"]
    await add(client, group_id, (await own_student()).id)

    await db.delete(subject)
    await db.flush()
    db.expire_all()

    assert await db.get(Group, group_id) is None
