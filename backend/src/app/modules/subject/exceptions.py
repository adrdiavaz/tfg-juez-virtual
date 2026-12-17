from fastapi import HTTPException, status


class SubjectNotFound(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_404_NOT_FOUND, {"code": "subject_not_found"})


class SubjectNameTaken(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "subject_name_taken"})


class SubjectNeedsTeacher(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "subject_needs_teacher"})


class SubjectHasActivities(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "subject_has_activities"})
