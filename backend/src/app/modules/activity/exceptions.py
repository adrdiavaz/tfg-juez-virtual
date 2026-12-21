from fastapi import HTTPException, status


class ActivityNotFound(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_404_NOT_FOUND, {"code": "activity_not_found"})


class ActivityOwnerRequired(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_403_FORBIDDEN, {"code": "activity_owner_required"})


class ActivityHasSubmissions(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "activity_has_submissions"})


class ActivityRetired(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "activity_retired"})


class ActivityAlreadyRetired(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "activity_already_retired"})


class ActivityNotExam(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "activity_not_exam"})


class ExamAlreadyOpened(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "exam_already_opened"})


class ExamCannotRemoveGroup(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "exam_cannot_remove_group"})


class ExamNotOpen(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "exam_not_open"})


class ExamCloseNotExtended(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "close_not_after_current"})


class InvalidExamSchedule(HTTPException):
    def __init__(self, code: str = "invalid_exam_schedule") -> None:
        super().__init__(status.HTTP_422_UNPROCESSABLE_CONTENT, {"code": code})


class CollaboratorNotFound(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_404_NOT_FOUND, {"code": "collaborator_not_found"})


class AlreadyCollaborator(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "already_collaborator"})


class TeacherIsSubjectTeacher(HTTPException):
    def __init__(self) -> None:
        super().__init__(status.HTTP_409_CONFLICT, {"code": "teacher_is_subject_teacher"})
