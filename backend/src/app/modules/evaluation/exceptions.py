from typing import Literal

from fastapi import HTTPException, status


class NoTestCases(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "no_test_cases"})


class InvalidSource(HTTPException):
    def __init__(
        self,
        code: Literal["wrong_extension", "source_too_large", "source_not_utf8", "source_empty"],
    ) -> None:
        super().__init__(status.HTTP_400_BAD_REQUEST, {"code": code})
