from fastapi import HTTPException, status

from app.modules.test_case.schemas import ArchiveError


class TestCaseNotFound(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_404_NOT_FOUND, {"code": "test_case_not_found"})


class TooManyCases(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "too_many_cases"})


class CasesTooLarge(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "cases_too_large"})


class ArchiveInvalid(HTTPException):
    def __init__(self, errors: list[ArchiveError]) -> None:
        super().__init__(
            status.HTTP_400_BAD_REQUEST,
            {"code": "invalid_archive", "errors": [error.model_dump() for error in errors]},
        )
