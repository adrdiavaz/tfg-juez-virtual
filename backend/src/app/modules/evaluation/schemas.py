from pydantic import BaseModel, ConfigDict

from app.modules.evaluation.models import JobStatus, Verdict


class ExecutionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    position: int
    verdict: Verdict
    time_ms: int
    memory_kb: int


class ReferenceSolutionOut(BaseModel):
    filename: str
    outdated: bool
    status: JobStatus
    verdict: Verdict | None
    compile_output: str | None
    executions: list[ExecutionOut]
