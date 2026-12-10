from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.modules.auth.dependencies import get_auth_service, require_role
from app.modules.auth.service import AuthService
from app.modules.group.repository import GroupRepository
from app.modules.student.csv_import import MAX_BYTES
from app.modules.student.schemas import (
    CsvRejected,
    ImportSummary,
    StudentIn,
    StudentOut,
    StudentPage,
    StudentRegistered,
    StudentRegisterIn,
    StudentSaved,
)
from app.modules.student.service import StudentService
from app.modules.user.models import AccountStatus, Role, User
from app.modules.user.repository import UserRepository
from app.modules.user.schemas import InvitationResult

require_teacher = require_role(Role.TEACHER)

router = APIRouter(prefix="/students", tags=["students"], dependencies=[Depends(require_teacher)])

Teacher = Annotated[User, Depends(require_teacher)]


def get_student_service(
    db: Annotated[AsyncSession, Depends(get_session)],
    auth: Annotated[AuthService, Depends(get_auth_service)],
    teacher: Teacher,
) -> StudentService:
    return StudentService(UserRepository(db), GroupRepository(db), auth, teacher)


Service = Annotated[StudentService, Depends(get_student_service)]


@router.get("", response_model=StudentPage)
async def list_students(
    service: Service,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
    search: Annotated[str | None, Query(max_length=255)] = None,
    status: AccountStatus | None = None,
    group_id: int | None = None,
) -> StudentPage:
    return await service.list(
        page=page, page_size=page_size, search=search, status=status, group_id=group_id
    )


@router.post("", response_model=StudentRegistered, status_code=status.HTTP_201_CREATED)
async def register_student(
    body: StudentRegisterIn, service: Service, response: Response
) -> StudentRegistered:
    user, invitation_sent, existing = await service.register(body)
    if existing:
        response.status_code = status.HTTP_200_OK
    return StudentRegistered(
        student=StudentOut.model_validate(user),
        invitation_sent=invitation_sent,
        existing=existing,
    )


@router.post("/import", response_model=ImportSummary, responses={400: {"model": CsvRejected}})
async def import_students(file: UploadFile, service: Service) -> ImportSummary:
    return await service.import_csv(await file.read(MAX_BYTES + 1))


@router.patch("/{student_id}", response_model=StudentSaved)
async def update_student(student_id: int, body: StudentIn, service: Service) -> StudentSaved:
    user, invitation_sent = await service.update(student_id, body)
    return StudentSaved(student=StudentOut.model_validate(user), invitation_sent=invitation_sent)


@router.post("/{student_id}/invitation", response_model=InvitationResult)
async def resend_invitation(student_id: int, service: Service) -> InvitationResult:
    return InvitationResult(invitation_sent=await service.resend_invitation(student_id))
