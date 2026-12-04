from fastapi import HTTPException, status

from app.modules.student.schemas import CsvError
from app.modules.user.exceptions import AccountNotFound


class StudentNotFound(AccountNotFound):
    code = "student_not_found"


class CsvInvalid(HTTPException):
    def __init__(self, errors: list[CsvError]) -> None:
        errors = sorted(errors, key=lambda e: (e.row or 0, e.field or ""))
        super().__init__(
            status.HTTP_400_BAD_REQUEST,
            {"code": "invalid_csv", "errors": [error.model_dump() for error in errors]},
        )
