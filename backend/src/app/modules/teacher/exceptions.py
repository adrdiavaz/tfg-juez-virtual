from fastapi import HTTPException, status

from app.modules.user.exceptions import AccountNotFound


class TeacherNotFound(AccountNotFound):
    code = "teacher_not_found"


class TeacherDisabled(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "teacher_disabled"})


class TeacherAmbiguous(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "teacher_ambiguous"})
