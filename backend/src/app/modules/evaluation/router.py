from typing import Annotated

from fastapi import APIRouter, Depends, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.modules.activity.repository import ActivityRepository
from app.modules.auth.dependencies import require_role
from app.modules.evaluation.repository import EvaluationRepository
from app.modules.evaluation.schemas import ReferenceSolutionOut
from app.modules.evaluation.service import MAX_SOURCE_BYTES, EvaluationService
from app.modules.test_case.repository import TestCaseRepository
from app.modules.user.models import Role, User

require_teacher = require_role(Role.TEACHER)

router = APIRouter(
    prefix="/activities/{activity_id}/reference-solution",
    tags=["evaluation"],
    dependencies=[Depends(require_teacher)],
)


def get_evaluation_service(
    db: Annotated[AsyncSession, Depends(get_session)],
    teacher: Annotated[User, Depends(require_teacher)],
) -> EvaluationService:
    return EvaluationService(
        EvaluationRepository(db), ActivityRepository(db), TestCaseRepository(db), teacher
    )


Service = Annotated[EvaluationService, Depends(get_evaluation_service)]


@router.get("")
async def get_reference_solution(activity_id: int, service: Service) -> ReferenceSolutionOut | None:
    return await service.get_reference(activity_id)


@router.put("", status_code=status.HTTP_202_ACCEPTED)
async def validate_reference_solution(
    activity_id: int, file: UploadFile, service: Service
) -> ReferenceSolutionOut:
    return await service.validate_reference(
        activity_id, file.filename or "", await file.read(MAX_SOURCE_BYTES + 1)
    )
