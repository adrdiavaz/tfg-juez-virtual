from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

MAX_CASES = 100
MAX_TEXT_BYTES = 1024 * 1024
MAX_TOTAL_BYTES = 10 * 1024 * 1024


def _storable(value: str) -> str:
    if len(value.encode()) > MAX_TEXT_BYTES:
        raise ValueError("Text cannot exceed 1 MiB.")
    if "\x00" in value:
        raise ValueError("NUL characters are not allowed.")
    return value


def _not_blank(value: str) -> str:
    if not value.strip():
        raise ValueError("Expected output cannot be blank.")
    return value


CaseInput = Annotated[str, Field(max_length=MAX_TEXT_BYTES), AfterValidator(_storable)]
CaseOutput = Annotated[CaseInput, AfterValidator(_not_blank)]


class TestCaseIn(BaseModel):
    input: CaseInput = ""
    expected_output: CaseOutput
    is_public: bool = False


class TestCasesIn(BaseModel):
    cases: list[TestCaseIn] = Field(min_length=1, max_length=MAX_CASES)


class TestCaseUpdateIn(BaseModel):
    input: CaseInput | None = None
    expected_output: CaseOutput | None = None
    is_public: bool | None = None

    @model_validator(mode="after")
    def reject_nulls(self) -> "TestCaseUpdateIn":
        for field in self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"Field '{field}' cannot be null.")
        return self


class TestCaseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    input: str
    expected_output: str
    is_public: bool


class ArchiveError(BaseModel):
    file: str | None
    code: str


class ArchiveRejectedDetail(BaseModel):
    code: Literal["invalid_archive"]
    errors: list[ArchiveError]


class ArchiveRejected(BaseModel):
    detail: ArchiveRejectedDetail
