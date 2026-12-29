from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.db.database import engine
from app.modules.activity.router import router as activity_router
from app.modules.auth.router import router as auth_router
from app.modules.evaluation.router import router as evaluation_router
from app.modules.group.router import router as group_router
from app.modules.student.router import router as student_router
from app.modules.subject.router import router as subject_router
from app.modules.teacher.router import router as teacher_router
from app.modules.test_case.router import router as test_case_router


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None]:
    yield
    await engine.dispose()


app = FastAPI(title="Juez virtual", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth_router)
app.include_router(teacher_router)
app.include_router(student_router)
app.include_router(group_router)
app.include_router(subject_router)
app.include_router(activity_router)
app.include_router(test_case_router)
app.include_router(evaluation_router)
