from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.modules.activity.models import ActivityMode, ActivityStatus
from app.modules.activity.repository import ActivityRepository
from app.modules.activity.schemas import (
    ActivityCreateIn,
    ActivityDeleteResult,
    ActivityDetail,
    ActivityPage,
    ActivityTeacherOut,
    ActivityUpdateIn,
    ExamCloseExtendIn,
)
from app.modules.activity.service import ActivityService
from app.modules.auth.dependencies import require_role
from app.modules.evaluation.repository import EvaluationRepository
from app.modules.group.repository import GroupRepository
from app.modules.group.schemas import GroupOut
from app.modules.subject.repository import SubjectRepository
from app.modules.teacher.schemas import TeacherRefIn
from app.modules.user.models import Role, User
from app.modules.user.repository import UserRepository

require_teacher = require_role(Role.TEACHER)

router = APIRouter(
    prefix="/activities", tags=["activities"], dependencies=[Depends(require_teacher)]
)

Teacher = Annotated[User, Depends(require_teacher)]


def get_activity_service(
    db: Annotated[AsyncSession, Depends(get_session)], teacher: Teacher
) -> ActivityService:
    return ActivityService(
        ActivityRepository(db),
        SubjectRepository(db),
        UserRepository(db),
        GroupRepository(db),
        EvaluationRepository(db),
        teacher,
    )


Service = Annotated[ActivityService, Depends(get_activity_service)]


@router.get("", response_model=ActivityPage)
async def list_activities(
    service: Service,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
    search: Annotated[str | None, Query(max_length=255)] = None,
    mode: ActivityMode | None = None,
    status: ActivityStatus | None = None,
    subject_id: int | None = None,
    group_id: int | None = None,
) -> ActivityPage:
    return await service.list(
        page=page,
        page_size=page_size,
        search=search,
        mode=mode,
        status=status,
        subject_id=subject_id,
        group_id=group_id,
    )


@router.post("", response_model=ActivityDetail, status_code=status.HTTP_201_CREATED)
async def create_activity(body: ActivityCreateIn, service: Service) -> ActivityDetail:
    return await service.create(body)


@router.get("/{activity_id}", response_model=ActivityDetail)
async def get_activity(activity_id: int, service: Service) -> ActivityDetail:
    return await service.get(activity_id)


@router.patch("/{activity_id}", response_model=ActivityDetail)
async def update_activity(
    activity_id: int, body: ActivityUpdateIn, service: Service
) -> ActivityDetail:
    return await service.update(activity_id, body)


@router.post("/{activity_id}/extend-close", response_model=ActivityDetail)
async def extend_exam_close(
    activity_id: int, body: ExamCloseExtendIn, service: Service
) -> ActivityDetail:
    return await service.extend_close(activity_id, body)


@router.delete("/{activity_id}", response_model=ActivityDeleteResult)
async def delete_activity(activity_id: int, service: Service) -> ActivityDeleteResult:
    return await service.delete(activity_id)


@router.get("/{activity_id}/groups", response_model=list[GroupOut])
async def list_activity_groups(activity_id: int, service: Service) -> Sequence[GroupOut]:
    return await service.list_groups(activity_id)


@router.get("/{activity_id}/collaborators", response_model=list[ActivityTeacherOut])
async def list_activity_teachers(
    activity_id: int, service: Service
) -> Sequence[ActivityTeacherOut]:
    return await service.list_teachers(activity_id)


@router.post(
    "/{activity_id}/collaborators",
    response_model=list[ActivityTeacherOut],
)
async def add_collaborator(
    activity_id: int, body: TeacherRefIn, service: Service
) -> Sequence[ActivityTeacherOut]:
    return await service.add_collaborator(activity_id, body.credential)


@router.delete(
    "/{activity_id}/collaborators/{teacher_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def remove_collaborator(activity_id: int, teacher_id: int, service: Service) -> None:
    await service.remove_collaborator(activity_id, teacher_id)
