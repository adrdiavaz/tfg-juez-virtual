import logging

from procrastinate import RetryStrategy
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import AsyncSessionLocal
from app.integrations.go_judge.runner import go_judge_runner
from app.modules.evaluation.evaluator import evaluate_job
from app.worker import app

logger = logging.getLogger(__name__)


@app.task(name="evaluate", retry=RetryStrategy(max_attempts=5, exponential_wait=2))
async def evaluate(job_id: int) -> None:
    async with go_judge_runner() as runner:
        await evaluate_job(AsyncSessionLocal, runner, job_id)


async def enqueue_evaluation(db: AsyncSession, job_id: int) -> None:
    connection = await (await db.connection()).get_raw_connection()
    await evaluate.configure(connection=connection.driver_connection).defer_async(job_id=job_id)


@app.periodic(cron="* * * * *")
@app.task(name="retry_stalled", queueing_lock="retry_stalled", pass_context=False)
async def retry_stalled(timestamp: int) -> None:
    for job in await app.job_manager.get_stalled_jobs(task_name="evaluate"):
        logger.warning("Retrying stalled job %s", job.id)
        await app.job_manager.retry_job(job)
