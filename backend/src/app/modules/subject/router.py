from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.modules.activity.repository import ActivityRepository
from app.modules.auth.dependencies import require_role
from app.modules.subject.repository import SubjectRepository
from app.modules.subject.schemas import SubjectIn, SubjectOut
from app.modules.subject.service import SubjectService
from app.modules.teacher.schemas import TeacherRefIn
from app.modules.user.models import Role, User
from app.modules.user.repository import UserRepository
from app.modules.user.schemas import AccountOut

require_teacher = require_role(Role.TEACHER)

router = APIRouter(prefix="/subjects", tags=["subjects"], dependencies=[Depends(require_teacher)])

Teacher = Annotated[User, Depends(require_teacher)]


def get_subject_service(
    db: Annotated[AsyncSession, Depends(get_session)], teacher: Teacher
) -> SubjectService:
    return SubjectService(
        SubjectRepository(db), UserRepository(db), ActivityRepository(db), teacher
    )


Service = Annotated[SubjectService, Depends(get_subject_service)]


@router.get("", response_model=list[SubjectOut])
async def list_subjects(service: Service) -> list[SubjectOut]:
    return await service.list()


@router.patch("/{subject_id}", response_model=SubjectOut)
async def rename_subject(subject_id: int, body: SubjectIn, service: Service) -> SubjectOut:
    return await service.rename(subject_id, body)


@router.delete("/{subject_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_subject(subject_id: int, service: Service) -> None:
    await service.delete(subject_id)


@router.get("/teacher-candidates", response_model=list[AccountOut])
async def list_teacher_candidates(
    service: Service, search: Annotated[str | None, Query(max_length=255)] = None
) -> Sequence[AccountOut]:
    return await service.candidates(search)


@router.post("", response_model=SubjectOut, status_code=status.HTTP_201_CREATED)
async def create_subject(body: SubjectIn, service: Service) -> SubjectOut:
    return await service.create(body)


@router.post("/{subject_id}/teachers", response_model=SubjectOut)
async def add_teacher(subject_id: int, body: TeacherRefIn, service: Service) -> SubjectOut:
    return await service.add_teacher(subject_id, body.credential)


@router.delete(
    "/{subject_id}/teachers/{teacher_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def remove_teacher(subject_id: int, teacher_id: int, service: Service) -> None:
    await service.remove_teacher(subject_id, teacher_id)
