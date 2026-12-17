import pytest
from httpx import AsyncClient, Response

from app.modules.user.models import AccountStatus, Role, User
from tests.conftest import MakeActivity, MakeSubject, MakeUser, login


def code(response: Response) -> str:
    return response.json()["detail"]["code"]


async def create(client: AsyncClient, name: str = "Algoritmia") -> Response:
    return await client.post("/subjects", json={"name": name})


@pytest.mark.parametrize("role", [Role.ADMIN, Role.STUDENT])
async def test_only_teachers_reach_subject_routes(
    client: AsyncClient, make_user: MakeUser, role: Role
) -> None:
    await login(client, await make_user(role=role))

    responses = [
        await client.get("/subjects"),
        await create(client),
        await client.post("/subjects/1/teachers", json={"credential": "x"}),
        await client.get("/subjects/teacher-candidates"),
        await client.delete("/subjects/1/teachers/1"),
        await client.patch("/subjects/1", json={"name": "x"}),
        await client.delete("/subjects/1"),
    ]

    assert {r.status_code for r in responses} == {403}


async def test_the_creator_becomes_a_teacher_of_the_subject(
    client: AsyncClient, teacher: User
) -> None:
    response = await create(client, "  Algoritmia  ")

    assert response.status_code == 201
    body = response.json()
    assert (body["name"], [t["id"] for t in body["teachers"]]) == ("Algoritmia", [teacher.id])
    assert (await client.get("/subjects")).json() == [body]


@pytest.mark.usefixtures("teacher")
@pytest.mark.parametrize("name", ["", "   ", "x" * 101])
async def test_create_rejects_an_invalid_name(client: AsyncClient, name: str) -> None:
    assert (await create(client, name)).status_code == 422


async def test_subject_names_are_unique_across_teachers(
    client: AsyncClient, teacher: User, make_user: MakeUser
) -> None:
    await create(client)
    repeated = await create(client)
    await login(client, await make_user(role=Role.TEACHER))

    assert (repeated.status_code, code(repeated)) == (409, "subject_name_taken")
    assert (await create(client)).status_code == 409


async def test_list_only_shows_the_subjects_the_teacher_manages(
    client: AsyncClient, teacher: User, make_subject: MakeSubject
) -> None:
    mine = await make_subject(teacher)
    await make_subject()

    assert [s["id"] for s in (await client.get("/subjects")).json()] == [mine.id]


async def test_a_teacher_adds_a_colleague_by_identifier_or_email(
    client: AsyncClient, teacher: User, make_user: MakeUser
) -> None:
    subject_id = (await create(client)).json()["id"]
    first, second = await make_user(role=Role.TEACHER), await make_user(role=Role.TEACHER)

    await client.post(f"/subjects/{subject_id}/teachers", json={"credential": first.identifier})
    response = await client.post(
        f"/subjects/{subject_id}/teachers", json={"credential": second.email}
    )
    again = await client.post(f"/subjects/{subject_id}/teachers", json={"credential": second.email})

    assert response.status_code == again.status_code == 200
    assert {t["id"] for t in response.json()["teachers"]} == {teacher.id, first.id, second.id}
    assert again.json() == response.json()
    await login(client, first)
    assert [s["id"] for s in (await client.get("/subjects")).json()] == [subject_id]


async def test_only_active_or_pending_teachers_can_be_added(
    client: AsyncClient, teacher: User, make_user: MakeUser
) -> None:
    subject_id = (await create(client)).json()["id"]
    pending = await make_user(role=Role.TEACHER, status=AccountStatus.PENDING, password=None)
    rejected = [
        await make_user(role=Role.TEACHER, status=AccountStatus.DISABLED),
        await make_user(role=Role.STUDENT),
        await make_user(role=Role.ADMIN),
    ]

    for user in rejected:
        response = await client.post(
            f"/subjects/{subject_id}/teachers", json={"credential": user.identifier}
        )
        assert (response.status_code, code(response)) == (404, "teacher_not_found")
    unknown = await client.post(f"/subjects/{subject_id}/teachers", json={"credential": "nadie"})
    assert (unknown.status_code, code(unknown)) == (404, "teacher_not_found")
    ok = await client.post(f"/subjects/{subject_id}/teachers", json={"credential": pending.email})
    assert ok.status_code == 200


async def test_a_teacher_can_leave_but_the_last_one_cannot(
    client: AsyncClient, teacher: User, make_user: MakeUser
) -> None:
    subject_id = (await create(client)).json()["id"]
    colleague = await make_user(role=Role.TEACHER)
    await client.post(f"/subjects/{subject_id}/teachers", json={"credential": colleague.email})

    removed = await client.delete(f"/subjects/{subject_id}/teachers/{teacher.id}")
    assert removed.status_code == 204
    assert (await client.get(f"/subjects/{subject_id}/teachers")).status_code == 405
    assert (await client.get("/subjects")).json() == []

    await login(client, colleague)
    last = await client.delete(f"/subjects/{subject_id}/teachers/{colleague.id}")
    assert (last.status_code, code(last)) == (409, "subject_needs_teacher")


async def test_a_teacher_cannot_touch_the_teachers_of_an_unmanaged_subject(
    client: AsyncClient, teacher: User, make_subject: MakeSubject, make_user: MakeUser
) -> None:
    other = await make_user(role=Role.TEACHER)
    foreign = await make_subject(other)

    responses = [
        await client.post(f"/subjects/{foreign.id}/teachers", json={"credential": teacher.email}),
        await client.delete(f"/subjects/{foreign.id}/teachers/{other.id}"),
        await client.delete("/subjects/999999/teachers/1"),
    ]

    assert [(r.status_code, code(r)) for r in responses] == [(404, "subject_not_found")] * 3


async def test_teacher_candidates_are_searchable_and_exclude_disabled_and_other_roles(
    client: AsyncClient, teacher: User, make_user: MakeUser
) -> None:
    colleague = await make_user(role=Role.TEACHER)
    disabled = await make_user(role=Role.TEACHER, status=AccountStatus.DISABLED)
    student = await make_user(role=Role.STUDENT)

    async def candidates(search: str) -> list[int]:
        response = await client.get("/subjects/teacher-candidates", params={"search": search})
        return [t["id"] for t in response.json()]

    assert await candidates(colleague.identifier) == [colleague.id]
    assert await candidates(teacher.email) == [teacher.id]
    assert await candidates(disabled.identifier) == []
    assert await candidates(student.identifier) == []


async def test_subject_with_activities_cannot_be_deleted(
    client: AsyncClient, teacher: User, subject: object, make_activity: MakeActivity
) -> None:
    from app.modules.subject.models import Subject

    assert isinstance(subject, Subject)
    await make_activity(teacher, subject=subject)

    response = await client.delete(f"/subjects/{subject.id}")
    assert (response.status_code, code(response)) == (409, "subject_has_activities")
