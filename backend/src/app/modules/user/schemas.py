from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, StringConstraints

from app.modules.user.models import AccountStatus, Role

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]


class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    first_name: str
    last_name: str
    role: Role


class AccountIn(BaseModel):
    first_name: Text
    last_name: Text
    identifier: Text
    email: EmailStr


class AccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    identifier: str
    email: str
    first_name: str
    last_name: str
    status: AccountStatus


class InvitationResult(BaseModel):
    invitation_sent: bool
