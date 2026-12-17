from datetime import UTC, datetime, timedelta, timezone

import pytest
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import (
    ActivityModality,
    ActivityMode,
    ActivityStatus,
    ProgrammingLanguage,
)
from app.modules.activity.repository import ActivityRepository
from app.modules.group.models import Group
from app.modules.subject.models import Subject
from app.modules.user.models import Role, User
from tests.conftest import MakeActivity, MakeSubject, MakeUser, login


def code(response: Response) -> str:
    return response.json()["detail"]["code"]


def study_payload(subject_id: int, **overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "title": "Práctica 1",
        "statement": "Suma dos enteros.",
        "subject_id": subject_id,
        "group_ids": [],
        "mode": "study",
        "modality": "individual",
        "language": "python",
        "time_limit_seconds": 1,
        "memory_limit_mb": 256,
    }
    return base | overrides


def exam_payload(
    subject_id: int, opens_at: datetime, closes_at: datetime, **overrides: object
) -> dict[str, object]:
    return study_payload(
        subject_id,
        title="Examen 1",
        mode="exam",
        opens_at=opens_at.isoformat(),
        closes_at=closes_at.isoformat(),
        **overrides,
    )


async def add_group(db: AsyncSession, subject: Subject, name: str = "grupoA") -> Group:
    group = Group(name=name, subject_id=subject.id)
    db.add(group)
    await db.flush()
    return group


@pytest.mark.parametrize("role", [Role.ADMIN, Role.STUDENT])
async def test_only_teachers_reach_activity_routes(
    client: AsyncClient, make_user: MakeUser, role: Role
) -> None:
    await login(client, await make_user(role=role))
    now = datetime.now(UTC)

    responses = [
        await client.get("/activities"),
        await client.post("/activities", json=study_payload(1)),
        await client.get("/activities/1"),
        await client.patch("/activities/1", json={"title": "x"}),
        await client.post(
            "/activities/1/extend-close",
            json={"closes_at": (now + timedelta(hours=2)).isoformat()},
        ),
        await client.delete("/activities/1"),
    ]

    assert {r.status_code for r in responses} == {403}


async def test_create_study_activity_sets_defaults_subject_and_groups(
    client: AsyncClient, db: AsyncSession, subject: Subject
) -> None:
    g1 = await add_group(db, subject, "grupoA")
    g2 = await add_group(db, subject, "grupoB")

    response = await client.post(
        "/activities",
        json={
            "title": "  Bucles  ",
            "statement": "  Imprime 1..N  ",
            "subject_id": subject.id,
            "group_ids": [g1.id, g2.id, g1.id],
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "Bucles"
    assert body["statement"] == "Imprime 1..N"
    assert body["subject"] == {"id": subject.id, "name": subject.name}
    assert [g["id"] for g in body["groups"]] == [g1.id, g2.id]
    assert body["mode"] == "study"
    assert body["modality"] == "individual"
    assert body["language"] == "python"
    assert body["time_limit_seconds"] == 1
    assert body["memory_limit_mb"] == 256
    assert body["opens_at"] is None
    assert body["closes_at"] is None
    assert body["status"] == "open"
    assert body["my_role"] == "owner"
    assert body["submission_count"] == 0


async def test_create_rejects_foreign_subject_or_groups_from_another_subject(
    client: AsyncClient,
    db: AsyncSession,
    subject: Subject,
    make_user: MakeUser,
    make_subject: MakeSubject,
) -> None:
    other_teacher = await make_user(role=Role.TEACHER)
    foreign_subject = await make_subject(other_teacher)
    foreign_group = await add_group(db, foreign_subject, "grupoAjeno")
    other_own_subject = await make_subject()
    # make another subject managed by current teacher with its own group
    my_other_group_resp = await client.post("/subjects", json={"name": "Otra asignatura"})
    my_other_subject_id = my_other_group_resp.json()["id"]
    other_subject_group = await client.post(
        "/groups", json={"name": "grupoOtro", "subject_id": my_other_subject_id}
    )

    r_foreign_subject = await client.post("/activities", json=study_payload(foreign_subject.id))
    assert (r_foreign_subject.status_code, code(r_foreign_subject)) == (404, "subject_not_found")

    r_foreign_group = await client.post(
        "/activities", json=study_payload(subject.id, group_ids=[foreign_group.id])
    )
    assert (r_foreign_group.status_code, code(r_foreign_group)) == (404, "group_not_found")

    r_cross_group = await client.post(
        "/activities",
        json=study_payload(subject.id, group_ids=[other_subject_group.json()["id"]]),
    )
    assert (r_cross_group.status_code, code(r_cross_group)) == (404, "group_not_found")
    assert other_own_subject.id != subject.id


async def test_create_exam_stores_timezone_aware_dates_and_validates_order(
    client: AsyncClient, subject: Subject
) -> None:
    cet = timezone(timedelta(hours=1))
    opens = datetime.now(cet) + timedelta(hours=2)
    closes = opens + timedelta(hours=2)

    invalid = await client.post("/activities", json=exam_payload(subject.id, closes, opens))
    assert invalid.status_code == 422

    past_open = datetime.now(cet) - timedelta(hours=1)
    past_close = past_open + timedelta(hours=2)
    past_exam = await client.post(
        "/activities", json=exam_payload(subject.id, past_open, past_close)
    )
    assert (past_exam.status_code, code(past_exam)) == (422, "open_must_be_in_future")

    missing = await client.post("/activities", json=study_payload(subject.id, mode="exam"))
    assert missing.status_code == 422

    study_with_dates = await client.post(
        "/activities",
        json=study_payload(subject.id, opens_at=opens.isoformat(), closes_at=closes.isoformat()),
    )
    assert study_with_dates.status_code == 422

    created = await client.post(
        "/activities", json=exam_payload(subject.id, opens, closes, modality="team")
    )
    assert created.status_code == 201
    body = created.json()
    assert body["mode"] == "exam"
    assert body["modality"] == "team"
    assert body["status"] == "upcoming"
    assert datetime.fromisoformat(body["opens_at"]) == opens.astimezone(UTC)
    assert datetime.fromisoformat(body["closes_at"]) == closes.astimezone(UTC)


@pytest.mark.parametrize(
    "patch",
    [
        {"title": "   "},
        {"statement": ""},
        {"time_limit_seconds": 0},
        {"time_limit_seconds": 31},
        {"memory_limit_mb": 8},
        {"memory_limit_mb": 2048},
        {"language": "rust"},
    ],
)
async def test_create_rejects_invalid_configuration(
    client: AsyncClient, subject: Subject, patch: dict[str, object]
) -> None:
    response = await client.post("/activities", json=study_payload(subject.id, **patch))
    assert response.status_code == 422


async def test_list_shows_subject_and_collaborated_activities_with_filters(
    client: AsyncClient,
    db: AsyncSession,
    teacher: User,
    subject: Subject,
    make_user: MakeUser,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
) -> None:
    colleague = await make_user(role=Role.TEACHER)
    shared_subject = await make_subject(teacher, colleague)
    other = await make_user(role=Role.TEACHER)
    foreign_subject = await make_subject(other)
    g1 = await add_group(db, subject, "grupo1")
    g2 = await add_group(db, subject, "grupo2")
    now = datetime.now(UTC)

    a_study = await make_activity(teacher, subject=subject, groups=[g1], title="Ordenación básica")
    a_shared = await make_activity(
        colleague, subject=shared_subject, title="Creada por colega de asignatura"
    )
    a_exam_open = await make_activity(
        other,
        subject=foreign_subject,
        title="Examen parcial",
        mode=ActivityMode.EXAM,
        opens_at=now - timedelta(hours=1),
        closes_at=now + timedelta(hours=1),
        collaborators=[teacher],
    )
    a_exam_upcoming = await make_activity(
        teacher,
        subject=subject,
        groups=[g2],
        title="Examen final",
        mode=ActivityMode.EXAM,
        opens_at=now + timedelta(days=2),
        closes_at=now + timedelta(days=2, hours=2),
    )
    a_exam_closed = await make_activity(
        teacher,
        subject=subject,
        title="Examen pasado",
        mode=ActivityMode.EXAM,
        opens_at=now - timedelta(days=3),
        closes_at=now - timedelta(days=2),
    )
    a_retired = await make_activity(
        teacher,
        subject=subject,
        title="Actividad retirada",
        submission_count=5,
        retired_at=now - timedelta(hours=2),
    )
    await make_activity(other, subject=foreign_subject, title="Ajena")

    all_res = await client.get("/activities")
    assert all_res.status_code == 200
    items = all_res.json()["items"]
    by_id = {item["id"]: item for item in items}
    assert set(by_id) == {
        a_study.id,
        a_shared.id,
        a_exam_open.id,
        a_exam_upcoming.id,
        a_exam_closed.id,
        a_retired.id,
    }
    assert by_id[a_study.id]["my_role"] == "owner"
    assert by_id[a_shared.id]["my_role"] == "owner"
    assert by_id[a_exam_open.id]["my_role"] == "collaborator"

    search_res = await client.get("/activities", params={"search": "parcial"})
    assert [i["id"] for i in search_res.json()["items"]] == [a_exam_open.id]

    subject_res = await client.get("/activities", params={"subject_id": shared_subject.id})
    assert [i["id"] for i in subject_res.json()["items"]] == [a_shared.id]

    group_res = await client.get("/activities", params={"group_id": g1.id})
    assert [i["id"] for i in group_res.json()["items"]] == [a_study.id]

    exam_res = await client.get("/activities", params={"mode": "exam"})
    assert {i["id"] for i in exam_res.json()["items"]} == {
        a_exam_open.id,
        a_exam_upcoming.id,
        a_exam_closed.id,
    }

    open_items = (await client.get("/activities", params={"status": "open"})).json()["items"]
    assert {i["id"] for i in open_items} == {a_study.id, a_shared.id, a_exam_open.id}
    assert [
        i["id"]
        for i in (await client.get("/activities", params={"status": "upcoming"})).json()["items"]
    ] == [a_exam_upcoming.id]
    assert [
        i["id"]
        for i in (await client.get("/activities", params={"status": "closed"})).json()["items"]
    ] == [a_exam_closed.id]
    assert [
        i["id"]
        for i in (await client.get("/activities", params={"status": "retired"})).json()["items"]
    ] == [a_retired.id]


async def test_all_teachers_of_subject_control_activity_equally(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
) -> None:
    colleague = await make_user(role=Role.TEACHER)
    shared_subject = await make_subject(teacher, colleague)
    now = datetime.now(UTC)
    exam = await make_activity(
        teacher,
        subject=shared_subject,
        mode=ActivityMode.EXAM,
        opens_at=now - timedelta(minutes=15),
        closes_at=now + timedelta(minutes=45),
    )

    await login(client, colleague)
    fetched = await client.get(f"/activities/{exam.id}")
    assert fetched.status_code == 200
    assert fetched.json()["my_role"] == "owner"

    edited = await client.patch(f"/activities/{exam.id}", json={"title": "Editada por colega"})
    assert edited.status_code == 200
    assert edited.json()["title"] == "Editada por colega"

    extended = await client.post(
        f"/activities/{exam.id}/extend-close",
        json={"closes_at": (now + timedelta(hours=2)).isoformat()},
    )
    assert extended.status_code == 200

    deleted = await client.delete(f"/activities/{exam.id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"outcome": "deleted", "activity": None}


async def test_foreign_activity_returns_404(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
) -> None:
    other = await make_user(role=Role.TEACHER)
    foreign = await make_activity(other, title="Privada")
    now = datetime.now(UTC)

    responses = [
        await client.get(f"/activities/{foreign.id}"),
        await client.patch(f"/activities/{foreign.id}", json={"title": "Cambio"}),
        await client.post(
            f"/activities/{foreign.id}/extend-close",
            json={"closes_at": (now + timedelta(hours=3)).isoformat()},
        ),
        await client.delete(f"/activities/{foreign.id}"),
    ]

    assert [(r.status_code, code(r)) for r in responses] == [(404, "activity_not_found")] * 4


async def test_update_by_blocks_and_groups_without_submissions(
    client: AsyncClient,
    db: AsyncSession,
    teacher: User,
    subject: Subject,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
) -> None:
    g1 = await add_group(db, subject, "grupoA")
    g2 = await add_group(db, subject, "grupoB")
    other_subject = await make_subject(teacher)
    g_other = await add_group(db, other_subject, "grupoOtra")
    activity = await make_activity(teacher, subject=subject, groups=[g1])
    now = datetime.now(UTC)

    general = await client.patch(
        f"/activities/{activity.id}",
        json={"title": "Nuevo título", "statement": "Nuevo enunciado", "group_ids": [g2.id]},
    )
    assert general.status_code == 200
    assert (general.json()["title"], general.json()["statement"]) == (
        "Nuevo título",
        "Nuevo enunciado",
    )
    assert [g["id"] for g in general.json()["groups"]] == [g2.id]

    evaluation = await client.patch(
        f"/activities/{activity.id}",
        json={"language": "cpp", "time_limit_seconds": 5, "memory_limit_mb": 512},
    )
    assert evaluation.status_code == 200
    assert evaluation.json()["language"] == "cpp"
    assert evaluation.json()["time_limit_seconds"] == 5
    assert evaluation.json()["memory_limit_mb"] == 512

    past_switch = await client.patch(
        f"/activities/{activity.id}",
        json={
            "mode": "exam",
            "opens_at": (now - timedelta(hours=1)).isoformat(),
            "closes_at": (now + timedelta(hours=1)).isoformat(),
        },
    )
    assert (past_switch.status_code, code(past_switch)) == (422, "open_must_be_in_future")

    opens = now + timedelta(days=1)
    closes = opens + timedelta(hours=2)
    availability = await client.patch(
        f"/activities/{activity.id}",
        json={
            "mode": "exam",
            "modality": "team",
            "opens_at": opens.isoformat(),
            "closes_at": closes.isoformat(),
        },
    )
    assert availability.status_code == 200
    assert availability.json()["mode"] == "exam"
    assert availability.json()["modality"] == "team"
    assert availability.json()["status"] == "upcoming"

    back_to_study = await client.patch(f"/activities/{activity.id}", json={"mode": "study"})
    assert back_to_study.status_code == 200
    assert back_to_study.json()["opens_at"] is None
    assert back_to_study.json()["closes_at"] is None

    # Moving subject without sending group_ids clears groups from the previous subject
    moved_clearing = await client.patch(
        f"/activities/{activity.id}", json={"subject_id": other_subject.id}
    )
    assert moved_clearing.status_code == 200
    assert moved_clearing.json()["subject"]["id"] == other_subject.id
    assert moved_clearing.json()["groups"] == []

    # Assigning a group from another subject after moving still fails
    bad_group = await client.patch(f"/activities/{activity.id}", json={"group_ids": [g2.id]})
    assert (bad_group.status_code, code(bad_group)) == (404, "group_not_found")

    # Moving back and setting groups explicitly in the same PATCH works
    moved_with_groups = await client.patch(
        f"/activities/{activity.id}",
        json={"subject_id": other_subject.id, "group_ids": [g_other.id]},
    )
    assert moved_with_groups.status_code == 200
    assert moved_with_groups.json()["subject"]["id"] == other_subject.id
    assert [g["id"] for g in moved_with_groups.json()["groups"]] == [g_other.id]


async def test_activity_with_submissions_locks_subject_mode_modality_language_and_limits(
    client: AsyncClient,
    db: AsyncSession,
    teacher: User,
    subject: Subject,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
) -> None:
    other_subject = await make_subject(teacher)
    g1 = await add_group(db, subject, "grupoA")
    activity = await make_activity(
        teacher,
        subject=subject,
        language=ProgrammingLanguage.PYTHON,
        modality=ActivityModality.INDIVIDUAL,
        submission_count=12,
    )

    ok = await client.patch(
        f"/activities/{activity.id}",
        json={"title": "Título corregido", "statement": "Aclaración", "group_ids": [g1.id]},
    )
    assert ok.status_code == 200
    assert [g["id"] for g in ok.json()["groups"]] == [g1.id]

    blocked_patches: list[dict[str, object]] = [
        {"subject_id": other_subject.id},
        {"mode": "exam"},
        {"modality": "team"},
        {"language": "java"},
        {"time_limit_seconds": 2},
        {"memory_limit_mb": 512},
    ]
    for patch in blocked_patches:
        res = await client.patch(f"/activities/{activity.id}", json=patch)
        assert (res.status_code, code(res)) == (409, "activity_has_submissions")


async def test_opened_exam_blocks_schedule_config_group_removal_and_allows_extending_close(
    client: AsyncClient,
    db: AsyncSession,
    teacher: User,
    subject: Subject,
    make_activity: MakeActivity,
) -> None:
    now = datetime.now(UTC)
    opens = now - timedelta(minutes=30)
    closes = now + timedelta(minutes=30)
    g1 = await add_group(db, subject, "grupoA")
    g2 = await add_group(db, subject, "grupoB")
    exam = await make_activity(
        teacher,
        subject=subject,
        groups=[g1],
        mode=ActivityMode.EXAM,
        opens_at=opens,
        closes_at=closes,
    )

    for patch in [
        {"closes_at": (closes + timedelta(minutes=20)).isoformat()},
        {"modality": "team"},
        {"language": "cpp"},
        {"time_limit_seconds": 5},
        {"memory_limit_mb": 512},
    ]:
        blocked = await client.patch(f"/activities/{exam.id}", json=patch)
        assert (blocked.status_code, code(blocked)) == (409, "exam_already_opened")

    remove_group = await client.patch(f"/activities/{exam.id}", json={"group_ids": []})
    assert (remove_group.status_code, code(remove_group)) == (409, "exam_cannot_remove_group")

    add_group_res = await client.patch(f"/activities/{exam.id}", json={"group_ids": [g1.id, g2.id]})
    assert add_group_res.status_code == 200
    assert {g["id"] for g in add_group_res.json()["groups"]} == {g1.id, g2.id}

    not_after = await client.post(
        f"/activities/{exam.id}/extend-close",
        json={"closes_at": closes.isoformat()},
    )
    assert (not_after.status_code, code(not_after)) == (409, "close_not_after_current")

    new_close = closes + timedelta(minutes=20)
    extended = await client.post(
        f"/activities/{exam.id}/extend-close",
        json={"closes_at": new_close.isoformat()},
    )
    assert extended.status_code == 200
    assert datetime.fromisoformat(extended.json()["closes_at"]) == new_close


async def test_closed_upcoming_or_study_activities_cannot_extend_close(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    now = datetime.now(UTC)
    study = await make_activity(teacher)
    upcoming = await make_activity(
        teacher,
        mode=ActivityMode.EXAM,
        opens_at=now + timedelta(hours=1),
        closes_at=now + timedelta(hours=2),
    )
    closed = await make_activity(
        teacher,
        mode=ActivityMode.EXAM,
        opens_at=now - timedelta(hours=2),
        closes_at=now - timedelta(minutes=1),
    )

    future = (now + timedelta(hours=5)).isoformat()
    res_study = await client.post(
        f"/activities/{study.id}/extend-close", json={"closes_at": future}
    )
    res_upcoming = await client.post(
        f"/activities/{upcoming.id}/extend-close", json={"closes_at": future}
    )
    res_closed = await client.post(
        f"/activities/{closed.id}/extend-close", json={"closes_at": future}
    )

    assert (res_study.status_code, code(res_study)) == (409, "activity_not_exam")
    assert (res_upcoming.status_code, code(res_upcoming)) == (409, "exam_not_open")
    assert (res_closed.status_code, code(res_closed)) == (409, "exam_not_open")


async def test_delete_removes_activity_without_submissions_and_retires_with_submissions(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    empty = await make_activity(teacher, submission_count=0)
    with_subs = await make_activity(teacher, submission_count=4)

    deleted = await client.delete(f"/activities/{empty.id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"outcome": "deleted", "activity": None}
    assert (await client.get(f"/activities/{empty.id}")).status_code == 404

    retired = await client.delete(f"/activities/{with_subs.id}")
    assert retired.status_code == 200
    assert retired.json()["outcome"] == "retired"
    assert retired.json()["activity"]["status"] == "retired"
    assert retired.json()["activity"]["submission_count"] == 4

    again = await client.delete(f"/activities/{with_subs.id}")
    assert (again.status_code, code(again)) == (409, "activity_already_retired")

    edit_retired = await client.patch(f"/activities/{with_subs.id}", json={"title": "Otro"})
    assert (edit_retired.status_code, code(edit_retired)) == (409, "activity_retired")


async def test_external_collaborator_can_edit_and_extend_but_cannot_delete(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
) -> None:
    owner = await make_user(role=Role.TEACHER)
    foreign_subject = await make_subject(owner)
    own_subject = await make_subject(teacher)
    now = datetime.now(UTC)
    exam = await make_activity(
        owner,
        subject=foreign_subject,
        mode=ActivityMode.EXAM,
        opens_at=now - timedelta(minutes=15),
        closes_at=now + timedelta(minutes=45),
        collaborators=[teacher],
    )

    edited = await client.patch(f"/activities/{exam.id}", json={"title": "Editado por colab"})
    assert edited.status_code == 200
    assert edited.json()["my_role"] == "collaborator"

    cannot_move = await client.patch(f"/activities/{exam.id}", json={"subject_id": own_subject.id})
    assert (cannot_move.status_code, code(cannot_move)) == (403, "activity_owner_required")

    extended = await client.post(
        f"/activities/{exam.id}/extend-close",
        json={"closes_at": (now + timedelta(hours=2)).isoformat()},
    )
    assert extended.status_code == 200

    denied = await client.delete(f"/activities/{exam.id}")
    assert (denied.status_code, code(denied)) == (403, "activity_owner_required")


async def test_closed_exam_rejects_group_removal_and_update_limits_group_ids(
    client: AsyncClient,
    db: AsyncSession,
    teacher: User,
    subject: Subject,
    make_activity: MakeActivity,
) -> None:
    now = datetime.now(UTC)
    g1 = await add_group(db, subject, "grupoCerrado")
    closed_exam = await make_activity(
        teacher,
        subject=subject,
        groups=[g1],
        mode=ActivityMode.EXAM,
        opens_at=now - timedelta(hours=3),
        closes_at=now - timedelta(hours=1),
    )

    remove_group = await client.patch(f"/activities/{closed_exam.id}", json={"group_ids": []})
    assert (remove_group.status_code, code(remove_group)) == (409, "exam_cannot_remove_group")

    too_many = await client.patch(
        f"/activities/{closed_exam.id}", json={"group_ids": list(range(1, 202))}
    )
    assert too_many.status_code == 422


async def test_collaborator_moving_activity_with_submissions_gets_owner_required(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
) -> None:
    owner = await make_user(role=Role.TEACHER)
    foreign_subject = await make_subject(owner)
    own_subject = await make_subject(teacher)
    activity = await make_activity(
        owner,
        subject=foreign_subject,
        submission_count=3,
        collaborators=[teacher],
    )

    res = await client.patch(f"/activities/{activity.id}", json={"subject_id": own_subject.id})
    assert (res.status_code, code(res)) == (403, "activity_owner_required")


async def test_sql_status_filter_matches_model_current_status_at_boundaries(
    db: AsyncSession,
    teacher: User,
    subject: Subject,
    make_activity: MakeActivity,
) -> None:
    now = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
    created = [
        await make_activity(teacher, subject=subject, title="study"),
        await make_activity(
            teacher,
            subject=subject,
            title="retired",
            submission_count=1,
            retired_at=now,
        ),
        await make_activity(
            teacher,
            subject=subject,
            title="upcoming",
            mode=ActivityMode.EXAM,
            opens_at=now + timedelta(seconds=1),
            closes_at=now + timedelta(hours=1),
        ),
        await make_activity(
            teacher,
            subject=subject,
            title="opens_exact_now",
            mode=ActivityMode.EXAM,
            opens_at=now,
            closes_at=now + timedelta(hours=1),
        ),
        await make_activity(
            teacher,
            subject=subject,
            title="closes_exact_now",
            mode=ActivityMode.EXAM,
            opens_at=now - timedelta(hours=1),
            closes_at=now,
        ),
        await make_activity(
            teacher,
            subject=subject,
            title="closed_past",
            mode=ActivityMode.EXAM,
            opens_at=now - timedelta(hours=2),
            closes_at=now - timedelta(seconds=1),
        ),
    ]

    repo = ActivityRepository(db)
    for status in ActivityStatus:
        items, total = await repo.list_for_teacher(
            teacher.id,
            search=None,
            mode=None,
            status=status,
            subject_id=subject.id,
            group_id=None,
            now=now,
            limit=50,
            offset=0,
        )
        expected_ids = {a.id for a in created if a.current_status(now) is status}
        assert {a.id for a in items} == expected_ids
        assert total == len(expected_ids)
