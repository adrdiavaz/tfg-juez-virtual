from pydantic import BaseModel

from app.modules.user.schemas import AccountIn, AccountOut, Text


class TeacherIn(AccountIn):
    pass


class TeacherOut(AccountOut):
    pass


class TeacherRefIn(BaseModel):
    credential: Text


class TeacherPage(BaseModel):
    items: list[TeacherOut]
    total: int
    page: int
    page_size: int


class TeacherSaved(BaseModel):
    teacher: TeacherOut
    invitation_sent: bool | None
