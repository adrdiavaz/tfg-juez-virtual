from datetime import UTC, datetime
from enum import StrEnum
from typing import Annotated

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints, model_validator

from app.modules.activity.models import (
    DEFAULT_MEMORY_LIMIT_MB,
    DEFAULT_TIME_LIMIT_SECONDS,
    MAX_MEMORY_LIMIT_MB,
    MAX_TIME_LIMIT_SECONDS,
    MIN_MEMORY_LIMIT_MB,
    MIN_TIME_LIMIT_SECONDS,
    ActivityModality,
    ActivityMode,
    ActivityRole,
    ActivityStatus,
    ProgrammingLanguage,
)
from app.modules.group.schemas import GroupRef
from app.modules.subject.schemas import SubjectRef
from app.modules.user.schemas import AccountOut

ActivityTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
ActivityStatement = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20_000)
]
TimeLimitSeconds = Annotated[int, Field(ge=MIN_TIME_LIMIT_SECONDS, le=MAX_TIME_LIMIT_SECONDS)]
MemoryLimitMb = Annotated[int, Field(ge=MIN_MEMORY_LIMIT_MB, le=MAX_MEMORY_LIMIT_MB)]

_NON_NULLABLE_UPDATE_FIELDS = (
    "title",
    "statement",
    "mode",
    "modality",
    "language",
    "time_limit_seconds",
    "memory_limit_mb",
    "subject_id",
    "group_ids",
)


class ActivityCreateIn(BaseModel):
    title: ActivityTitle
    statement: ActivityStatement
    subject_id: int
    group_ids: list[int] = Field(default=[], max_length=200)
    mode: ActivityMode = ActivityMode.STUDY
    modality: ActivityModality = ActivityModality.INDIVIDUAL
    language: ProgrammingLanguage = ProgrammingLanguage.PYTHON
    time_limit_seconds: TimeLimitSeconds = DEFAULT_TIME_LIMIT_SECONDS
    memory_limit_mb: MemoryLimitMb = DEFAULT_MEMORY_LIMIT_MB
    opens_at: AwareDatetime | None = None
    closes_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def validate_schedule(self) -> "ActivityCreateIn":
        if self.opens_at is not None:
            self.opens_at = self.opens_at.astimezone(UTC)
        if self.closes_at is not None:
            self.closes_at = self.closes_at.astimezone(UTC)

        if self.mode is ActivityMode.STUDY:
            if self.opens_at is not None or self.closes_at is not None:
                raise ValueError("Study activities cannot define opening or closing dates.")
            return self

        if self.opens_at is None or self.closes_at is None:
            raise ValueError("Exam activities require opening and closing dates.")
        if self.closes_at <= self.opens_at:
            raise ValueError("Closing time must be after opening time.")
        return self


class ActivityUpdateIn(BaseModel):
    title: ActivityTitle | None = None
    statement: ActivityStatement | None = None
    subject_id: int | None = None
    group_ids: list[int] | None = Field(default=None, max_length=200)
    mode: ActivityMode | None = None
    modality: ActivityModality | None = None
    language: ProgrammingLanguage | None = None
    time_limit_seconds: TimeLimitSeconds | None = None
    memory_limit_mb: MemoryLimitMb | None = None
    opens_at: AwareDatetime | None = None
    closes_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def validate_fields(self) -> "ActivityUpdateIn":
        for field in _NON_NULLABLE_UPDATE_FIELDS:
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"Field '{field}' cannot be null.")
        if self.opens_at is not None:
            self.opens_at = self.opens_at.astimezone(UTC)
        if self.closes_at is not None:
            self.closes_at = self.closes_at.astimezone(UTC)
        return self


class ExamCloseExtendIn(BaseModel):
    closes_at: AwareDatetime

    @model_validator(mode="after")
    def normalize_utc(self) -> "ExamCloseExtendIn":
        self.closes_at = self.closes_at.astimezone(UTC)
        return self


class ActivitySummary(BaseModel):
    id: int
    title: str
    subject: SubjectRef
    groups: list[GroupRef]
    mode: ActivityMode
    modality: ActivityModality
    language: ProgrammingLanguage
    status: ActivityStatus
    my_role: ActivityRole
    opens_at: datetime | None
    closes_at: datetime | None
    retired_at: datetime | None
    submission_count: int
    created_at: datetime
    updated_at: datetime


class ActivityDetail(ActivitySummary):
    statement: str
    time_limit_seconds: int
    memory_limit_mb: int


class ActivityPage(BaseModel):
    items: list[ActivitySummary]
    total: int
    page: int
    page_size: int


class ActivityDeleteOutcome(StrEnum):
    DELETED = "deleted"
    RETIRED = "retired"


class ActivityDeleteResult(BaseModel):
    outcome: ActivityDeleteOutcome
    activity: ActivityDetail | None = None


class ActivityTeacherOut(AccountOut):
    role: ActivityRole
