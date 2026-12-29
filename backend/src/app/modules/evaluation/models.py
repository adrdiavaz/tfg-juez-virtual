from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, ForeignKey, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base, str_enum
from app.modules.activity.models import ProgrammingLanguage


class Verdict(StrEnum):
    ACCEPTED = "accepted"
    WRONG_ANSWER = "wrong_answer"
    COMPILE_ERROR = "compile_error"
    RUNTIME_ERROR = "runtime_error"
    TIME_LIMIT_EXCEEDED = "time_limit_exceeded"
    MEMORY_LIMIT_EXCEEDED = "memory_limit_exceeded"


class JobStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    FINISHED = "finished"
    FAILED = "failed"


class ReferenceSolution(Base):
    __tablename__ = "reference_solutions"

    id: Mapped[int] = mapped_column(primary_key=True)
    activity_id: Mapped[int] = mapped_column(
        ForeignKey("activities.id", ondelete="CASCADE"), unique=True
    )
    filename: Mapped[str]
    source: Mapped[str] = mapped_column(Text)
    outdated: Mapped[bool] = mapped_column(default=False)

    job: Mapped["EvaluationJob"] = relationship(
        back_populates="reference_solution", lazy="raise", passive_deletes=True
    )


class EvaluationJob(Base):
    __tablename__ = "evaluation_jobs"

    id: Mapped[int] = mapped_column(primary_key=True)
    reference_solution_id: Mapped[int] = mapped_column(
        ForeignKey("reference_solutions.id", ondelete="CASCADE"), unique=True
    )
    status: Mapped[JobStatus] = mapped_column(
        str_enum(JobStatus, "job_status"), default=JobStatus.QUEUED
    )
    language: Mapped[ProgrammingLanguage] = mapped_column(
        str_enum(ProgrammingLanguage, "programming_language")
    )
    time_limit_seconds: Mapped[int]
    memory_limit_mb: Mapped[int]
    verdict: Mapped[Verdict | None] = mapped_column(str_enum(Verdict, "verdict"))
    compile_output: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    reference_solution: Mapped[ReferenceSolution] = relationship(back_populates="job", lazy="raise")
    executions: Mapped[list["Execution"]] = relationship(
        order_by="Execution.position", lazy="raise", passive_deletes=True
    )


class Execution(Base):
    __tablename__ = "executions"

    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(
        ForeignKey("evaluation_jobs.id", ondelete="CASCADE"), index=True
    )
    test_case_id: Mapped[int | None] = mapped_column(
        ForeignKey("test_cases.id", ondelete="SET NULL"), index=True
    )
    position: Mapped[int]
    verdict: Mapped[Verdict] = mapped_column(str_enum(Verdict, "verdict"))
    output: Mapped[str] = mapped_column(Text)
    time_ms: Mapped[int]
    memory_kb: Mapped[int]
