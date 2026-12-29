from collections.abc import Sequence

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.modules.activity.models import Activity
from app.modules.evaluation.models import EvaluationJob, JobStatus, ReferenceSolution
from app.modules.test_case.models import TestCase


class EvaluationRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_reference(self, activity_id: int) -> ReferenceSolution | None:
        return await self.db.scalar(
            select(ReferenceSolution)
            .where(ReferenceSolution.activity_id == activity_id)
            .options(joinedload(ReferenceSolution.job).selectinload(EvaluationJob.executions))
        )

    async def lock_activity(self, activity_id: int) -> bool:
        found = await self.db.scalar(
            select(Activity.id).where(Activity.id == activity_id).with_for_update()
        )
        return found is not None

    async def replace_reference(self, reference: ReferenceSolution) -> None:
        await self.lock_activity(reference.activity_id)
        await self.db.execute(
            delete(ReferenceSolution).where(ReferenceSolution.activity_id == reference.activity_id)
        )
        self.db.add(reference)
        await self.db.flush()

    async def mark_outdated(self, activity_id: int) -> None:
        await self.db.execute(
            update(ReferenceSolution)
            .where(ReferenceSolution.activity_id == activity_id)
            .values(outdated=True)
        )

    async def get_job(self, job_id: int) -> EvaluationJob | None:
        return await self.db.scalar(
            select(EvaluationJob)
            .where(EvaluationJob.id == job_id)
            .options(selectinload(EvaluationJob.reference_solution))
            .with_for_update()
        )

    async def get_job_status(self, job_id: int) -> JobStatus | None:
        return await self.db.scalar(select(EvaluationJob.status).where(EvaluationJob.id == job_id))

    async def existing_cases(self, case_ids: Sequence[int]) -> set[int]:
        found = await self.db.scalars(
            select(TestCase.id)
            .where(TestCase.id.in_(case_ids))
            .with_for_update(read=True, key_share=True)
        )
        return set(found)
