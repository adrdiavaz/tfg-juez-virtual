from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.modules.auth.dependencies import require_role
from app.modules.group.repository import GroupRepository
from app.modules.group.schemas import GroupDetail, GroupIn, GroupOut, MembersIn
from app.modules.group.service import GroupService
from app.modules.subject.repository import SubjectRepository
from app.modules.user.models import Role, User

require_teacher = require_role(Role.TEACHER)

router = APIRouter(prefix="/groups", tags=["groups"], dependencies=[Depends(require_teacher)])

Teacher = Annotated[User, Depends(require_teacher)]


def get_group_service(
    db: Annotated[AsyncSession, Depends(get_session)], teacher: Teacher
) -> GroupService:
    return GroupService(GroupRepository(db), SubjectRepository(db), teacher)


Service = Annotated[GroupService, Depends(get_group_service)]


@router.get("", response_model=list[GroupOut])
async def list_groups(service: Service, subject_id: int | None = None) -> list[GroupOut]:
    return await service.list(subject_id)


@router.post("", response_model=GroupOut, status_code=status.HTTP_201_CREATED)
async def create_group(body: GroupIn, service: Service) -> GroupOut:
    return await service.create(body)


@router.get("/{group_id}", response_model=GroupDetail)
async def get_group(group_id: int, service: Service) -> GroupDetail:
    return await service.get(group_id)


@router.post("/{group_id}/members", response_model=GroupDetail)
async def add_members(group_id: int, body: MembersIn, service: Service) -> GroupDetail:
    return await service.add_members(group_id, body.student_ids)


@router.delete(
    "/{group_id}/members/{student_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def remove_member(group_id: int, student_id: int, service: Service) -> None:
    await service.remove_member(group_id, student_id)
