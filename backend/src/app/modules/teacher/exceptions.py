from app.modules.user.exceptions import AccountNotFound


class TeacherNotFound(AccountNotFound):
    code = "teacher_not_found"
