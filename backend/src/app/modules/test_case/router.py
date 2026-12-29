from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Depends, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.modules.activity.repository import ActivityRepository
from app.modules.auth.dependencies import require_role
from app.modules.evaluation.repository import EvaluationRepository
from app.modules.test_case.models import TestCase
from app.modules.test_case.repository import TestCaseRepository
from app.modules.test_case.schemas import (
    MAX_TOTAL_BYTES,
    ArchiveRejected,
    TestCaseIn,
    TestCaseOut,
    TestCasesIn,
    TestCaseUpdateIn,
)
from app.modules.test_case.service import TestCaseService
from app.modules.user.models import Role, User

require_teacher = require_role(Role.TEACHER)

router = APIRouter(
    prefix="/activities/{activity_id}/test-cases",
    tags=["test-cases"],
    dependencies=[Depends(require_teacher)],
)


def get_test_case_service(
    db: Annotated[AsyncSession, Depends(get_session)],
    teacher: Annotated[User, Depends(require_teacher)],
) -> TestCaseService:
    return TestCaseService(
        TestCaseRepository(db), ActivityRepository(db), EvaluationRepository(db), teacher
    )


Service = Annotated[TestCaseService, Depends(get_test_case_service)]


@router.get("", response_model=list[TestCaseOut])
async def list_test_cases(activity_id: int, service: Service) -> Sequence[TestCase]:
    return await service.list(activity_id)


@router.post("", response_model=list[TestCaseOut], status_code=status.HTTP_201_CREATED)
async def create_test_cases(
    activity_id: int, body: TestCasesIn, service: Service
) -> Sequence[TestCase]:
    return await service.create(activity_id, body.cases)


@router.post(
    "/import-preview",
    response_model=list[TestCaseIn],
    responses={400: {"model": ArchiveRejected}},
)
async def preview_test_cases_import(
    activity_id: int, file: UploadFile, service: Service
) -> Sequence[TestCaseIn]:
    return await service.preview_import(activity_id, await file.read(MAX_TOTAL_BYTES + 1))


@router.patch("/{case_id}", response_model=TestCaseOut)
async def update_test_case(
    activity_id: int, case_id: int, body: TestCaseUpdateIn, service: Service
) -> TestCase:
    return await service.update(activity_id, case_id, body)


@router.delete("/{case_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_test_case(activity_id: int, case_id: int, service: Service) -> None:
    await service.delete(activity_id, case_id)
