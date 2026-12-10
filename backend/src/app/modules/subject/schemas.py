from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.modules.user.schemas import AccountOut, Text

SubjectName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class SubjectIn(BaseModel):
    name: SubjectName


class SubjectRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class SubjectOut(SubjectRef):
    teachers: list[AccountOut]
    group_count: int
    student_count: int


class TeacherRefIn(BaseModel):
    credential: Text
