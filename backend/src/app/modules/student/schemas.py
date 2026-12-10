from typing import Literal

from pydantic import BaseModel, Field

from app.modules.group.schemas import GroupRef
from app.modules.user.schemas import AccountIn, AccountOut


class StudentIn(AccountIn):
    pass


class StudentOut(AccountOut):
    groups: list[GroupRef] = []


class StudentRegisterIn(StudentIn):
    group_ids: list[int] = Field(default=[], max_length=100)


class StudentPage(BaseModel):
    items: list[StudentOut]
    total: int
    page: int
    page_size: int


class StudentSaved(BaseModel):
    student: StudentOut
    invitation_sent: bool | None


class StudentRegistered(StudentSaved):
    existing: bool


class ImportSummary(BaseModel):
    created: list[StudentOut]
    existing: list[StudentOut]
    invitation_not_sent: list[StudentOut]


class CsvError(BaseModel):
    row: int | None
    field: str | None
    code: str
    identifier: str | None = None
    email: str | None = None


class CsvRejectedDetail(BaseModel):
    code: Literal["invalid_csv"]
    errors: list[CsvError]


class CsvRejected(BaseModel):
    detail: CsvRejectedDetail
