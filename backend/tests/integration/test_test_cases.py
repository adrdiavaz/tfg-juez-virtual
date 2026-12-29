from collections.abc import Mapping
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import Activity, ActivityMode
from app.modules.test_case import service as test_case_service
from app.modules.test_case.repository import TestCaseRepository as CaseRepository
from app.modules.user.models import Role, User
from tests.conftest import MakeActivity, MakeUser, login
from tests.unit.test_cases_zip import make_zip

CASE = {"input": "1 2\n", "expected_output": "3\n", "is_public": True}


def code(response: Response) -> str:
    return response.json()["detail"]["code"]


def url(activity: Activity, suffix: str = "") -> str:
    return f"/activities/{activity.id}/test-cases{suffix}"


async def add(client: AsyncClient, activity: Activity, *cases: Mapping[str, object]) -> Response:
    return await client.post(url(activity), json={"cases": list(cases or (CASE,))})


async def upload(client: AsyncClient, activity: Activity, content: bytes) -> Response:
    return await client.post(
        url(activity, "/import-preview"), files={"file": ("casos.zip", content)}
    )


async def every_route(client: AsyncClient, activity: Activity, case_id: int) -> list[Response]:
    return [
        await client.get(url(activity)),
        await add(client, activity),
        await upload(client, activity, make_zip({"1.in": "1", "1.out": "1"})),
        await client.patch(url(activity, f"/{case_id}"), json={"is_public": False}),
        await client.delete(url(activity, f"/{case_id}")),
    ]


async def test_teacher_creates_edits_and_deletes_cases(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)

    created = await add(client, activity, CASE, {"expected_output": "0"})
    assert created.status_code == 201
    first, second = created.json()
    assert first == {"id": first["id"], **CASE}
    assert (second["input"], second["is_public"]) == ("", False)

    edited = await client.patch(
        url(activity, f"/{second['id']}"), json={"input": "0 0", "is_public": True}
    )
    assert edited.status_code == 200
    assert edited.json() == {
        "id": second["id"],
        "input": "0 0",
        "expected_output": "0",
        "is_public": True,
    }

    deleted = await client.delete(url(activity, f"/{first['id']}"))
    assert deleted.status_code == 204
    assert (await client.get(url(activity))).json() == [edited.json()]


async def test_cases_keep_their_order(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    outputs = [str(n) for n in range(30)]

    await add(client, activity, *({"expected_output": o} for o in outputs))

    listed = (await client.get(url(activity))).json()
    assert [case["expected_output"] for case in listed] == outputs


@pytest.mark.parametrize(
    "case",
    [
        {"input": "1"},
        {"input": "1", "expected_output": " \n"},
        {"input": "\x00", "expected_output": "1"},
        {"input": "a" * (1024 * 1024 + 1), "expected_output": "1"},
        {"input": "1", "expected_output": "ñ" * (600 * 1024)},
    ],
)
async def test_invalid_case_is_rejected(
    client: AsyncClient, teacher: User, make_activity: MakeActivity, case: dict[str, object]
) -> None:
    activity = await make_activity(teacher)

    response = await add(client, activity, CASE, case)

    assert response.status_code == 422
    assert (await client.get(url(activity))).json() == []


async def test_update_rejects_nulls_and_blank_output(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    case_id = (await add(client, activity)).json()[0]["id"]

    for patch in ({"input": None}, {"expected_output": ""}, {"is_public": None}):
        response = await client.patch(url(activity, f"/{case_id}"), json=patch)
        assert response.status_code == 422


async def test_import_preview_returns_cases_without_saving_them(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add(client, activity)

    preview = await upload(client, activity, make_zip({"1.in": "7 9", "1.out": "3"}))

    assert preview.status_code == 200
    assert preview.json() == [{"input": "7 9", "expected_output": "3", "is_public": False}]
    assert len((await client.get(url(activity))).json()) == 1

    confirmed = await add(client, activity, *preview.json())
    assert confirmed.status_code == 201
    assert len((await client.get(url(activity))).json()) == 2


async def test_import_rejects_the_whole_archive_listing_every_error(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)

    response = await upload(
        client, activity, make_zip({"1.in": "1", "1.out": "1", "7.in": "7", "8.out": "8"})
    )

    assert response.status_code == 400
    assert response.json()["detail"] == {
        "code": "invalid_archive",
        "errors": [
            {"file": "7.in", "code": "missing_output"},
            {"file": "8.out", "code": "missing_input"},
        ],
    }


async def test_limits_count_the_cases_already_stored(
    client: AsyncClient,
    teacher: User,
    make_activity: MakeActivity,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    activity = await make_activity(teacher)
    archive = make_zip({"1.in": "1", "1.out": "1"})
    case_id = (await add(client, activity, {"expected_output": "ñ" * 10})).json()[0]["id"]

    monkeypatch.setattr(test_case_service, "MAX_CASES", 1)
    for response in (await add(client, activity), await upload(client, activity, archive)):
        assert (response.status_code, code(response)) == (409, "too_many_cases")

    monkeypatch.setattr(test_case_service, "MAX_CASES", 100)
    monkeypatch.setattr(test_case_service, "MAX_TOTAL_BYTES", 21)
    for response in (
        await add(client, activity),
        await upload(client, activity, archive),
        await client.patch(url(activity, f"/{case_id}"), json={"input": "12"}),
    ):
        assert (response.status_code, code(response)) == (409, "cases_too_large")

    fits = await client.patch(url(activity, f"/{case_id}"), json={"input": "1"})
    assert fits.status_code == 200


async def test_locked_activities_show_their_cases_but_reject_changes(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    now = datetime.now(UTC)
    submitted = await make_activity(teacher)
    opened = await make_activity(
        teacher,
        mode=ActivityMode.EXAM,
        opens_at=now + timedelta(hours=1),
        closes_at=now + timedelta(hours=2),
    )
    retired = await make_activity(teacher)
    ids = {a.id: (await add(client, a)).json()[0]["id"] for a in (submitted, opened, retired)}
    submitted.submission_count = 1
    opened.opens_at = now - timedelta(hours=1)
    retired.retired_at = now

    for activity, expected in (
        (submitted, "activity_has_submissions"),
        (opened, "exam_already_opened"),
        (retired, "activity_retired"),
    ):
        listed, *writes = await every_route(client, activity, ids[activity.id])
        assert (listed.status_code, len(listed.json())) == (200, 1)
        assert [(r.status_code, code(r)) for r in writes] == [(409, expected)] * 4


async def test_collaborator_manages_cases(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    owner = await make_user(role=Role.TEACHER)
    activity = await make_activity(owner, collaborators=[teacher])
    case_id = (await add(client, activity)).json()[0]["id"]

    responses = await every_route(client, activity, case_id)

    assert [r.status_code for r in responses] == [200, 201, 200, 200, 204]


async def test_teacher_without_access_gets_not_found(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    activity = await make_activity(await make_user(role=Role.TEACHER))

    responses = await every_route(client, activity, 1)

    assert [(r.status_code, code(r)) for r in responses] == [(404, "activity_not_found")] * 5


async def test_case_of_another_activity_is_not_found(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    other = await make_activity(teacher)
    foreign_id = (await add(client, other)).json()[0]["id"]

    for response in (
        await client.patch(url(activity, f"/{foreign_id}"), json={"is_public": False}),
        await client.delete(url(activity, f"/{foreign_id}")),
    ):
        assert (response.status_code, code(response)) == (404, "test_case_not_found")


@pytest.mark.parametrize("role", [Role.STUDENT, Role.ADMIN])
async def test_private_cases_are_never_returned_to_non_teachers(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity, role: Role
) -> None:
    activity = await make_activity(teacher)
    secret = {"input": "entrada-secreta", "expected_output": "salida-secreta"}
    case_id = (await add(client, activity, secret)).json()[0]["id"]
    await login(client, await make_user(role=role))

    responses = await every_route(client, activity, case_id)
    responses.append(await client.get(f"/activities/{activity.id}"))

    assert {r.status_code for r in responses} == {403}
    assert not any("secreta" in r.text for r in responses)


async def test_deleting_the_activity_deletes_its_cases(
    client: AsyncClient, db: AsyncSession, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)
    await add(client, activity)

    await client.delete(f"/activities/{activity.id}")

    assert await CaseRepository(db).list(activity.id) == []
