import csv
import io

from pydantic import ValidationError

from app.modules.student.schemas import CsvError, StudentIn

MAX_BYTES = 1024 * 1024
MAX_ROWS = 500

COLUMNS = {
    "identificador": "identifier",
    "nombre": "first_name",
    "apellidos": "last_name",
    "correo": "email",
}


def _file_error(code: str) -> tuple[list[tuple[int, StudentIn]], list[CsvError]]:
    return [], [CsvError(row=None, field=None, code=code)]


def parse_students_csv(
    content: bytes,
) -> tuple[list[tuple[int, StudentIn]], list[CsvError]]:
    if len(content) > MAX_BYTES:
        return _file_error("too_large")
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return _file_error("not_utf8")
    if not text.strip():
        return _file_error("empty")

    first_line = text.lstrip().splitlines()[0]
    delimiter = ";" if first_line.count(";") > first_line.count(",") else ","
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)

    header = [cell.strip().lower() for cell in next(reader)]
    if len(header) != len(COLUMNS) or set(header) != set(COLUMNS):
        return _file_error("bad_header")
    fields = [COLUMNS[name] for name in header]

    rows: list[tuple[int, StudentIn]] = []
    errors: list[CsvError] = []
    identifiers: set[str] = set()
    emails: set[str] = set()
    for cells in reader:
        row = reader.line_num
        if not any(cell.strip() for cell in cells):
            continue
        if len(rows) + len(errors) >= MAX_ROWS:
            return _file_error("too_many_rows")
        if len(cells) != len(fields):
            errors.append(CsvError(row=row, field=None, code="bad_columns"))
            continue
        record = {field: cell.strip() for field, cell in zip(fields, cells, strict=True)}
        identifier, email = record["identifier"] or None, record["email"] or None
        blank = [field for field, value in record.items() if not value]
        if blank:
            errors += [
                CsvError(row=row, field=field, code="required", identifier=identifier, email=email)
                for field in blank
            ]
            continue
        try:
            student = StudentIn.model_validate(record)
        except ValidationError as error:
            errors += [
                CsvError(
                    row=row,
                    field=str(problem["loc"][0]),
                    code=(
                        "too_long"
                        if problem["type"] == "string_too_long"
                        else ("invalid_email" if problem["loc"][0] == "email" else "invalid")
                    ),
                    identifier=identifier,
                    email=email,
                )
                for problem in error.errors()
            ]
            continue
        lowered = student.email.lower()
        duplicated = (
            "identifier"
            if student.identifier in identifiers
            else ("email" if lowered in emails else None)
        )
        if duplicated:
            errors.append(
                CsvError(
                    row=row,
                    field=duplicated,
                    code="duplicate_in_file",
                    identifier=student.identifier,
                    email=student.email,
                )
            )
        else:
            identifiers.add(student.identifier)
            emails.add(lowered)
            rows.append((row, student))
    return (rows, errors) if rows or errors else _file_error("empty")
