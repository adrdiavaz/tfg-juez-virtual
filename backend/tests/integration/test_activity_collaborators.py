import uuid
from datetime import UTC, datetime

from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import ActivityCollaborator
from app.modules.group.models import Group, GroupMember
from app.modules.user.models import AccountStatus, Role, User
from tests.conftest import MakeActivity, MakeSubject, MakeUser, login


def code(response: Response) -> str:
    return response.json()["detail"]["code"]


def url(activity_id: int, teacher_id: int | None = None) -> str:
    base = f"/activities/{activity_id}/collaborators"
    return base if teacher_id is None else f"{base}/{teacher_id}"


async def stored(db: AsyncSession, activity_id: int, teacher_id: int) -> bool:
    row = await db.scalar(
        select(ActivityCollaborator.teacher_id).where(
            ActivityCollaborator.activity_id == activity_id,
            ActivityCollaborator.teacher_id == teacher_id,
        )
    )
    return row is not None


async def test_list_shows_subject_teachers_as_owners(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    collaborator = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher, collaborators=[collaborator])

    response = await client.get(url(activity.id))

    assert response.status_code == 200
    assert [(t["id"], t["role"]) for t in response.json()] == [
        (teacher.id, "owner"),
        (collaborator.id, "collaborator"),
    ]


async def test_owner_adds_active_teacher_by_any_credential(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    first = await make_user(role=Role.TEACHER)
    second = await make_user(role=Role.TEACHER)
    third = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher)

    by_identifier = await client.post(url(activity.id), json={"credential": first.identifier})
    by_username = await client.post(url(activity.id), json={"credential": second.username})
    by_email = await client.post(url(activity.id), json={"credential": third.email.upper()})

    assert by_identifier.status_code == by_username.status_code == by_email.status_code == 200
    roles = {t["id"]: t["role"] for t in by_email.json()}
    assert roles == {
        teacher.id: "owner",
        first.id: "collaborator",
        second.id: "collaborator",
        third.id: "collaborator",
    }


async def test_pending_teacher_can_be_added(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    pending = await make_user(role=Role.TEACHER, status=AccountStatus.PENDING, password=None)
    activity = await make_activity(teacher)

    response = await client.post(url(activity.id), json={"credential": pending.identifier})

    assert response.status_code == 200


async def test_unknown_teacher_is_rejected(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)

    response = await client.post(url(activity.id), json={"credential": "no-existe"})

    assert response.status_code == 404
    assert code(response) == "teacher_not_found"


async def test_non_teacher_accounts_are_treated_as_nonexistent(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    student = await make_user(role=Role.STUDENT)
    admin = await make_user(role=Role.ADMIN)
    activity = await make_activity(teacher)

    for account in (student, admin):
        response = await client.post(url(activity.id), json={"credential": account.identifier})
        assert response.status_code == 404
        assert code(response) == "teacher_not_found"


async def test_disabled_teacher_is_rejected(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    disabled = await make_user(role=Role.TEACHER, status=AccountStatus.DISABLED)
    activity = await make_activity(teacher)

    response = await client.post(url(activity.id), json={"credential": disabled.identifier})

    assert response.status_code == 409
    assert code(response) == "teacher_disabled"


async def test_existing_collaborator_is_rejected(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    collaborator = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher, collaborators=[collaborator])

    response = await client.post(url(activity.id), json={"credential": collaborator.identifier})

    assert response.status_code == 409
    assert code(response) == "already_collaborator"


async def test_subject_teachers_including_self_are_rejected(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
) -> None:
    co_teacher = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher, subject=await make_subject(teacher, co_teacher))

    for account in (teacher, co_teacher):
        response = await client.post(url(activity.id), json={"credential": account.identifier})
        assert response.status_code == 409
        assert code(response) == "teacher_is_subject_teacher"


async def test_blank_credential_is_invalid(
    client: AsyncClient, teacher: User, make_activity: MakeActivity
) -> None:
    activity = await make_activity(teacher)

    response = await client.post(url(activity.id), json={"credential": "   "})

    assert response.status_code == 422


async def test_owner_removes_collaborator_who_loses_access(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
) -> None:
    collaborator = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher, collaborators=[collaborator])

    removed = await client.delete(url(activity.id, collaborator.id))
    remaining = await client.get(url(activity.id))
    await client.post("/auth/logout")
    await login(client, collaborator)
    access = await client.get(f"/activities/{activity.id}")

    assert removed.status_code == 204
    assert [t["id"] for t in remaining.json()] == [teacher.id]
    assert access.status_code == 404


async def test_remove_requires_an_existing_collaborator(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
) -> None:
    stranger = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher)

    for teacher_id in (stranger.id, teacher.id):
        response = await client.delete(url(activity.id, teacher_id))
        assert response.status_code == 404
        assert code(response) == "collaborator_not_found"


async def test_collaborator_can_list_but_not_modify(
    client: AsyncClient,
    make_user: MakeUser,
    make_activity: MakeActivity,
) -> None:
    owner = await make_user(role=Role.TEACHER)
    collaborator = await make_user(role=Role.TEACHER)
    other = await make_user(role=Role.TEACHER)
    activity = await make_activity(owner, collaborators=[collaborator])
    await login(client, collaborator)

    listed = await client.get(url(activity.id))
    added = await client.post(url(activity.id), json={"credential": other.identifier})
    removed = await client.delete(url(activity.id, collaborator.id))

    assert listed.status_code == 200
    assert {t["id"] for t in listed.json()} == {owner.id, collaborator.id}
    assert added.status_code == removed.status_code == 403
    assert code(added) == code(removed) == "activity_owner_required"


async def test_teacher_without_access_gets_not_found(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    owner = await make_user(role=Role.TEACHER)
    activity = await make_activity(owner)

    responses = [
        await client.get(url(activity.id)),
        await client.post(url(activity.id), json={"credential": teacher.identifier}),
        await client.delete(url(activity.id, teacher.id)),
        await client.get(f"/activities/{activity.id}/groups"),
    ]

    assert [r.status_code for r in responses] == [404, 404, 404, 404]
    assert all(code(r) == "activity_not_found" for r in responses)


async def test_retired_activity_is_read_only(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    collaborator = await make_user(role=Role.TEACHER)
    other = await make_user(role=Role.TEACHER)
    activity = await make_activity(
        teacher, collaborators=[collaborator], retired_at=datetime.now(UTC)
    )

    listed = await client.get(url(activity.id))
    added = await client.post(url(activity.id), json={"credential": other.identifier})
    removed = await client.delete(url(activity.id, collaborator.id))

    assert listed.status_code == 200
    assert added.status_code == removed.status_code == 409
    assert code(added) == code(removed) == "activity_retired"


async def test_collaborator_sees_activity_in_panel(
    client: AsyncClient, teacher: User, make_user: MakeUser, make_activity: MakeActivity
) -> None:
    collaborator = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher)
    await client.post(url(activity.id), json={"credential": collaborator.identifier})
    await client.post("/auth/logout")
    await login(client, collaborator)

    response = await client.get("/activities")

    items = response.json()["items"]
    assert [(a["id"], a["my_role"]) for a in items] == [(activity.id, "collaborator")]


async def test_collaborator_added_to_subject_stops_being_collaborator(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    promoted = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher, collaborators=[promoted])

    added = await client.post(
        f"/subjects/{activity.subject_id}/teachers", json={"credential": promoted.identifier}
    )
    listed = await client.get(url(activity.id))

    assert added.status_code == 200
    assert {(t["id"], t["role"]) for t in listed.json()} == {
        (teacher.id, "owner"),
        (promoted.id, "owner"),
    }
    assert len(listed.json()) == 2
    assert not await stored(db, activity.id, promoted.id)


async def test_former_collaborator_removed_from_subject_loses_access(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
) -> None:
    promoted = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher, collaborators=[promoted])
    subject_url = f"/subjects/{activity.subject_id}/teachers"
    await client.post(subject_url, json={"credential": promoted.identifier})

    removed = await client.delete(f"{subject_url}/{promoted.id}")
    await client.post("/auth/logout")
    await login(client, promoted)
    access = await client.get(f"/activities/{activity.id}")

    assert removed.status_code == 204
    assert access.status_code == 404


async def test_moving_activity_drops_collaborators_who_teach_the_new_subject(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    co_teacher = await make_user(role=Role.TEACHER)
    external = await make_user(role=Role.TEACHER)
    target = await make_subject(teacher, co_teacher)
    activity = await make_activity(teacher, collaborators=[co_teacher, external])

    moved = await client.patch(f"/activities/{activity.id}", json={"subject_id": target.id})
    listed = await client.get(url(activity.id))

    assert moved.status_code == 200
    assert {(t["id"], t["role"]) for t in listed.json()} == {
        (teacher.id, "owner"),
        (co_teacher.id, "owner"),
        (external.id, "collaborator"),
    }
    assert not await stored(db, activity.id, co_teacher.id)
    assert await stored(db, activity.id, external.id)


async def named_teacher(
    make_user: MakeUser, db: AsyncSession, first: str, last: str, **kwargs: object
) -> User:
    user = await make_user(role=Role.TEACHER, **kwargs)
    user.first_name, user.last_name = first, last
    await db.flush()
    return user


async def test_teacher_can_be_added_by_full_name(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    last = uuid.uuid4().hex[:8]
    named = await named_teacher(make_user, db, "Marta", last)
    activity = await make_activity(teacher)

    response = await client.post(
        url(activity.id), json={"credential": f"  marta   {last.upper()} "}
    )

    assert response.status_code == 200
    assert named.id in {t["id"] for t in response.json()}


async def test_disabled_teacher_by_full_name_is_reported_as_disabled(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    last = uuid.uuid4().hex[:8]
    await named_teacher(make_user, db, "Marta", last, status=AccountStatus.DISABLED)
    activity = await make_activity(teacher)

    response = await client.post(url(activity.id), json={"credential": f"Marta {last}"})

    assert response.status_code == 409
    assert code(response) == "teacher_disabled"


async def test_ambiguous_full_name_is_rejected(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    last = uuid.uuid4().hex[:8]
    await named_teacher(make_user, db, "Marta", last)
    await named_teacher(make_user, db, "Marta", last)
    activity = await make_activity(teacher)

    response = await client.post(url(activity.id), json={"credential": f"Marta {last}"})

    assert response.status_code == 409
    assert code(response) == "teacher_ambiguous"


async def test_student_full_name_is_not_a_teacher(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    last = uuid.uuid4().hex[:8]
    student = await make_user(role=Role.STUDENT)
    student.first_name, student.last_name = "Marta", last
    await db.flush()
    activity = await make_activity(teacher)

    response = await client.post(url(activity.id), json={"credential": f"Marta {last}"})

    assert response.status_code == 404
    assert code(response) == "teacher_not_found"


async def test_collaborator_lists_and_assigns_subject_groups(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_subject: MakeSubject,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    owner = await make_user(role=Role.TEACHER)
    subject = await make_subject(owner)
    first = Group(name="grupo-a", subject_id=subject.id)
    second = Group(name="grupo-b", subject_id=subject.id)
    foreign = Group(name="grupo-ajeno", subject_id=(await make_subject(owner)).id)
    db.add_all([first, second, foreign])
    await db.flush()
    db.add(GroupMember(group_id=first.id, student_id=(await make_user()).id))
    await db.flush()
    activity = await make_activity(owner, subject=subject, groups=[first], collaborators=[teacher])

    listed = await client.get(f"/activities/{activity.id}/groups")
    assigned = await client.patch(
        f"/activities/{activity.id}", json={"group_ids": [first.id, second.id]}
    )

    assert listed.status_code == 200
    assert [(g["id"], g["member_count"]) for g in listed.json()] == [
        (first.id, 1),
        (second.id, 0),
    ]
    assert assigned.status_code == 200
    assert {g["id"] for g in assigned.json()["groups"]} == {first.id, second.id}


async def test_deleting_activity_removes_its_collaborators(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    collaborator = await make_user(role=Role.TEACHER)
    activity = await make_activity(teacher, collaborators=[collaborator])
    activity_id, collaborator_id = activity.id, collaborator.id

    deleted = await client.delete(f"/activities/{activity_id}")

    assert deleted.status_code == 200
    assert not await stored(db, activity_id, collaborator_id)


async def test_full_name_is_tried_when_credential_belongs_to_another_role(
    client: AsyncClient,
    teacher: User,
    make_user: MakeUser,
    make_activity: MakeActivity,
    db: AsyncSession,
) -> None:
    full_name = f"Marta {uuid.uuid4().hex[:8]}"
    student = await make_user(role=Role.STUDENT)
    student.identifier = full_name
    named = await named_teacher(make_user, db, *full_name.split())
    activity = await make_activity(teacher)

    response = await client.post(url(activity.id), json={"credential": full_name})

    assert response.status_code == 200
    assert named.id in {t["id"] for t in response.json()}
