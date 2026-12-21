from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.modules.group.models import Group
from app.modules.user.schemas import AccountOut

GroupName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class GroupIn(BaseModel):
    name: GroupName
    subject_id: int


class GroupRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    subject_id: int
    subject_name: str


class GroupOut(GroupRef):
    member_count: int

    @classmethod
    def of(cls, group: Group, subject_name: str, member_count: int) -> "GroupOut":
        return cls(
            id=group.id,
            name=group.name,
            subject_id=group.subject_id,
            subject_name=subject_name,
            member_count=member_count,
        )


class GroupDetail(GroupOut):
    members: list[AccountOut]


class MembersIn(BaseModel):
    student_ids: Annotated[list[int], Field(min_length=1, max_length=500)]
