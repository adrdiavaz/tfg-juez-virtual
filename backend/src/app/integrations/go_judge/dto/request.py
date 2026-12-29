from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class _Dto(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class MemoryFile(_Dto):
    content: str


class PreparedFile(_Dto):
    file_id: str


class Collector(_Dto):
    name: str
    max: int


class Cmd(_Dto):
    args: list[str]
    env: list[str]
    files: list[MemoryFile | Collector]
    cpu_limit: int
    clock_limit: int
    memory_limit: int
    proc_limit: int
    copy_in: dict[str, MemoryFile | PreparedFile]
    copy_out_cached: list[str] | None = None
