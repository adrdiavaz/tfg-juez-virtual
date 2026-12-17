from datetime import UTC, datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from app.modules.activity.models import (
    Activity,
    ActivityModality,
    ActivityMode,
    ActivityStatus,
    ProgrammingLanguage,
)
from app.modules.activity.schemas import ActivityCreateIn, ActivityUpdateIn

NOW = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)


def make_activity_model(**overrides: object) -> Activity:
    fields: dict[str, object] = {
        "title": "actividad1",
        "statement": "Enunciado",
        "subject_id": 1,
        "mode": ActivityMode.STUDY,
        "modality": ActivityModality.INDIVIDUAL,
        "language": ProgrammingLanguage.PYTHON,
        "time_limit_seconds": 1,
        "memory_limit_mb": 256,
        "opens_at": None,
        "closes_at": None,
        "owner_id": 1,
        "submission_count": 0,
        "retired_at": None,
    }
    return Activity(**(fields | overrides))


def test_study_status_is_open_unless_retired() -> None:
    activity = make_activity_model()
    assert activity.current_status(NOW) is ActivityStatus.OPEN

    activity.retire(NOW)
    assert activity.current_status(NOW) is ActivityStatus.RETIRED


@pytest.mark.parametrize(
    ("offset_open", "offset_close", "expected"),
    [
        (timedelta(hours=1), timedelta(hours=3), ActivityStatus.UPCOMING),
        (timedelta(hours=-1), timedelta(hours=1), ActivityStatus.OPEN),
        (timedelta(hours=-3), timedelta(hours=-1), ActivityStatus.CLOSED),
        (timedelta(hours=-2), timedelta(seconds=0), ActivityStatus.CLOSED),
    ],
)
def test_exam_status_depends_on_server_time(
    offset_open: timedelta, offset_close: timedelta, expected: ActivityStatus
) -> None:
    exam = make_activity_model(
        mode=ActivityMode.EXAM,
        opens_at=NOW + offset_open,
        closes_at=NOW + offset_close,
    )
    assert exam.current_status(NOW) is expected


def test_retired_takes_precedence_over_exam_dates() -> None:
    exam = make_activity_model(
        mode=ActivityMode.EXAM,
        opens_at=NOW - timedelta(hours=1),
        closes_at=NOW + timedelta(hours=1),
        retired_at=NOW,
    )
    assert exam.current_status(NOW) is ActivityStatus.RETIRED


def test_retire_rejects_already_retired() -> None:
    activity = make_activity_model(retired_at=NOW)
    with pytest.raises(ValueError):
        activity.retire(NOW)


def test_extend_close_updates_open_exam_and_rejects_invalid_cases() -> None:
    exam = make_activity_model(
        mode=ActivityMode.EXAM,
        opens_at=NOW - timedelta(hours=1),
        closes_at=NOW + timedelta(hours=1),
    )
    new_close = NOW + timedelta(hours=2)
    exam.extend_close(new_close, NOW)
    assert exam.closes_at == new_close

    with pytest.raises(ValueError):
        exam.extend_close(new_close, NOW)

    upcoming = make_activity_model(
        mode=ActivityMode.EXAM,
        opens_at=NOW + timedelta(hours=1),
        closes_at=NOW + timedelta(hours=3),
    )
    with pytest.raises(ValueError):
        upcoming.extend_close(NOW + timedelta(hours=4), NOW)

    study = make_activity_model()
    with pytest.raises(ValueError):
        study.extend_close(NOW + timedelta(hours=4), NOW)


def test_create_schema_normalizes_timezones_to_utc() -> None:
    cet = timezone(timedelta(hours=1))
    payload = ActivityCreateIn(
        title="  examen1  ",
        statement="  Resolver  ",
        subject_id=1,
        mode=ActivityMode.EXAM,
        opens_at=datetime(2026, 12, 16, 10, 0, tzinfo=cet),
        closes_at=datetime(2026, 12, 16, 12, 0, tzinfo=cet),
    )
    assert payload.title == "examen1"
    assert payload.opens_at == datetime(2026, 12, 16, 9, 0, tzinfo=UTC)
    assert payload.closes_at == datetime(2026, 12, 16, 11, 0, tzinfo=UTC)


def test_create_schema_rejects_invalid_schedules_and_naive_datetimes() -> None:
    with pytest.raises(ValidationError):
        ActivityCreateIn(
            title="estudio",
            statement="Enunciado",
            subject_id=1,
            mode=ActivityMode.STUDY,
            opens_at=NOW,
        )

    with pytest.raises(ValidationError):
        ActivityCreateIn(
            title="examen",
            statement="Enunciado",
            subject_id=1,
            mode=ActivityMode.EXAM,
            opens_at=NOW,
            closes_at=NOW,
        )

    with pytest.raises(ValidationError):
        ActivityCreateIn(
            title="examen",
            statement="Enunciado",
            subject_id=1,
            mode=ActivityMode.EXAM,
            opens_at=datetime(2026, 12, 16, 10, 0),
            closes_at=datetime(2026, 12, 16, 12, 0),
        )


def test_update_schema_rejects_explicit_null_on_required_fields() -> None:
    with pytest.raises(ValidationError):
        ActivityUpdateIn.model_validate({"title": None})
    with pytest.raises(ValidationError):
        ActivityUpdateIn.model_validate({"subject_id": None})
    with pytest.raises(ValidationError):
        ActivityUpdateIn.model_validate({"group_ids": None})
