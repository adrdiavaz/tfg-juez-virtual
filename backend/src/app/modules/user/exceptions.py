from typing import ClassVar

from fastapi import HTTPException, status


class IdentifierTaken(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "identifier_taken"})


class EmailTaken(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "email_taken"})


class InvalidStatus(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "invalid_status"})


class AccountNotFound(HTTPException):
    code: ClassVar[str]

    def __init__(self) -> None:
        super().__init__(status.HTTP_404_NOT_FOUND, {"code": self.code})
