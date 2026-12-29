from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.test_case.models import TestCase


class TestCaseRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list(self, activity_id: int) -> Sequence[TestCase]:
        result = await self.db.scalars(
            select(TestCase).where(TestCase.activity_id == activity_id).order_by(TestCase.id)
        )
        return result.all()

    async def get(self, activity_id: int, case_id: int) -> TestCase | None:
        return await self.db.scalar(
            select(TestCase).where(TestCase.id == case_id, TestCase.activity_id == activity_id)
        )

    async def usage(self, activity_id: int) -> tuple[int, int]:
        size = func.octet_length(TestCase.input) + func.octet_length(TestCase.expected_output)
        row = await self.db.execute(
            select(func.count(), func.coalesce(func.sum(size), 0)).where(
                TestCase.activity_id == activity_id
            )
        )
        count, total = row.one()
        return count, total

    async def add(self, cases: Sequence[TestCase]) -> None:
        self.db.add_all(cases)
        await self.db.flush()

    async def save(self) -> None:
        await self.db.flush()

    async def delete(self, case: TestCase) -> None:
        await self.db.delete(case)
        await self.db.flush()
