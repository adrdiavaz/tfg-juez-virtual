from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base, str_enum

DEFAULT_TIME_LIMIT_SECONDS = 1
MIN_TIME_LIMIT_SECONDS = 1
MAX_TIME_LIMIT_SECONDS = 30

DEFAULT_MEMORY_LIMIT_MB = 256
MIN_MEMORY_LIMIT_MB = 16
MAX_MEMORY_LIMIT_MB = 1024


class ActivityMode(StrEnum):
    STUDY = "study"
    EXAM = "exam"


class ActivityModality(StrEnum):
    INDIVIDUAL = "individual"
    TEAM = "team"


class ActivityStatus(StrEnum):
    OPEN = "open"
    UPCOMING = "upcoming"
    CLOSED = "closed"
    RETIRED = "retired"


class ActivityRole(StrEnum):
    OWNER = "owner"
    COLLABORATOR = "collaborator"


class ProgrammingLanguage(StrEnum):
    PYTHON = "python"
    JAVA = "java"
    C = "c"
    CPP = "cpp"


class Activity(Base):
    __tablename__ = "activities"
    __table_args__ = (
        CheckConstraint(
            "(mode = 'study' AND opens_at IS NULL AND closes_at IS NULL) OR "
            "(mode = 'exam' AND opens_at IS NOT NULL AND closes_at IS NOT NULL "
            "AND closes_at > opens_at)",
            "valid_schedule",
        ),
        CheckConstraint(
            f"time_limit_seconds >= {MIN_TIME_LIMIT_SECONDS} "
            f"AND time_limit_seconds <= {MAX_TIME_LIMIT_SECONDS}",
            "valid_time_limit",
        ),
        CheckConstraint(
            f"memory_limit_mb >= {MIN_MEMORY_LIMIT_MB} "
            f"AND memory_limit_mb <= {MAX_MEMORY_LIMIT_MB}",
            "valid_memory_limit",
        ),
        CheckConstraint("submission_count >= 0", "non_negative_submissions"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]
    statement: Mapped[str] = mapped_column(Text)
    mode: Mapped[ActivityMode] = mapped_column(str_enum(ActivityMode, "activity_mode"))
    modality: Mapped[ActivityModality] = mapped_column(
        str_enum(ActivityModality, "activity_modality")
    )
    language: Mapped[ProgrammingLanguage] = mapped_column(
        str_enum(ProgrammingLanguage, "programming_language")
    )
    time_limit_seconds: Mapped[int] = mapped_column(default=DEFAULT_TIME_LIMIT_SECONDS)
    memory_limit_mb: Mapped[int] = mapped_column(default=DEFAULT_MEMORY_LIMIT_MB)
    opens_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    closes_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    subject_id: Mapped[int] = mapped_column(
        ForeignKey("subjects.id", ondelete="RESTRICT"), index=True
    )
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    submission_count: Mapped[int] = mapped_column(default=0, server_default="0")
    retired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    @property
    def has_submissions(self) -> bool:
        return self.submission_count > 0

    @property
    def is_retired(self) -> bool:
        return self.retired_at is not None

    def current_status(self, now: datetime) -> ActivityStatus:
        if self.retired_at is not None:
            return ActivityStatus.RETIRED
        if self.mode is ActivityMode.STUDY:
            return ActivityStatus.OPEN
        if self.opens_at is None or self.closes_at is None:
            raise ValueError("exam activity must define opens_at and closes_at")
        if now < self.opens_at:
            return ActivityStatus.UPCOMING
        if now < self.closes_at:
            return ActivityStatus.OPEN
        return ActivityStatus.CLOSED

    def is_exam_opened(self, now: datetime) -> bool:
        return self.mode is ActivityMode.EXAM and self.opens_at is not None and now >= self.opens_at

    def retire(self, now: datetime) -> None:
        if self.retired_at is not None:
            raise ValueError("activity is already retired")
        self.retired_at = now

    def extend_close(self, new_closes_at: datetime, now: datetime) -> None:
        if (
            self.mode is not ActivityMode.EXAM
            or self.current_status(now) is not ActivityStatus.OPEN
        ):
            raise ValueError("only open exams can extend their closing time")
        if self.closes_at is None or new_closes_at <= self.closes_at:
            raise ValueError("new closing time must be after the current closing time")
        self.closes_at = new_closes_at


class ActivityCollaborator(Base):
    __tablename__ = "activity_collaborators"

    activity_id: Mapped[int] = mapped_column(
        ForeignKey("activities.id", ondelete="CASCADE"), primary_key=True
    )
    teacher_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class ActivityGroup(Base):
    __tablename__ = "activity_groups"

    activity_id: Mapped[int] = mapped_column(
        ForeignKey("activities.id", ondelete="CASCADE"), primary_key=True
    )
    group_id: Mapped[int] = mapped_column(
        ForeignKey("groups.id", ondelete="CASCADE"), primary_key=True, index=True
    )
