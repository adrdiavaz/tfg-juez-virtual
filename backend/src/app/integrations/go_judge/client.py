import httpx
from pydantic import TypeAdapter

from app.core.config import Settings
from app.integrations.go_judge.dto.request import Cmd
from app.integrations.go_judge.dto.result import Result
from app.modules.evaluation.runner import RunnerUnavailable

_NS_PER_SECOND = 1_000_000_000
_results = TypeAdapter(list[Result])


def create_http_client(settings: Settings) -> httpx.AsyncClient:
    token = settings.go_judge_auth_token
    return httpx.AsyncClient(
        base_url=settings.go_judge_url,
        timeout=settings.go_judge_timeout,
        headers={"Authorization": f"Bearer {token}"} if token else {},
    )


class GoJudgeClient:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self.http = http

    async def run(self, cmd: Cmd) -> Result:
        body = {"cmd": [cmd.model_dump(by_alias=True, exclude_none=True)]}
        read = (self.http.timeout.read or 0) + cmd.clock_limit / _NS_PER_SECOND
        timeout = httpx.Timeout(self.http.timeout.connect, read=read)
        try:
            response = await self.http.post("/run", json=body, timeout=timeout)
            response.raise_for_status()
            [result] = _results.validate_python(response.json())
        except (httpx.HTTPError, ValueError) as e:
            raise RunnerUnavailable(f"go-judge /run failed: {e!r}") from e
        return result

    async def delete_file(self, file_id: str) -> None:
        try:
            (await self.http.delete(f"/file/{file_id}")).raise_for_status()
        except httpx.HTTPError as e:
            raise RunnerUnavailable(f"go-judge DELETE /file failed: {e!r}") from e
