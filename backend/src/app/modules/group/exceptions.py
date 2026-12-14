from fastapi import HTTPException, status


class GroupNotFound(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_404_NOT_FOUND, {"code": "group_not_found"})


class GroupNameTaken(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "group_name_taken"})
