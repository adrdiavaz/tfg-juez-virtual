import pytest

from app.modules.student.csv_import import MAX_BYTES, MAX_ROWS, parse_students_csv

HEADER = "identificador,nombre,apellidos,correo"


def parse(text: str) -> tuple[list[tuple[int, str]], list[tuple[int | None, str | None, str]]]:
    rows, errors = parse_students_csv(text.encode())
    return (
        [(row, student.identifier) for row, student in rows],
        [(e.row, e.field, e.code) for e in errors],
    )


def test_parses_rows_with_their_file_line() -> None:
    text = f"{HEADER}\nuvus1,Ana,Pérez,ana@example.com\n\nuvus2,Luis,Gil,luis@example.com\n"

    assert parse(text) == ([(2, "uvus1"), (4, "uvus2")], [])


def test_accepts_semicolon_bom_and_any_column_order_and_case() -> None:
    text = "﻿Correo;Nombre;Apellidos;Identificador\nana@example.com;Ana;Pérez;uvus1\n"

    rows, errors = parse_students_csv(text.encode("utf-8"))

    assert errors == []
    assert [(s.identifier, s.first_name, s.email) for _, s in rows] == [
        ("uvus1", "Ana", "ana@example.com")
    ]


def test_quoted_fields_may_contain_the_separator() -> None:
    rows, errors = parse_students_csv(
        f'{HEADER}\nuvus1,Ana,"Pérez, Gil",ana@example.com\n'.encode()
    )

    assert errors == []
    assert rows[0][1].last_name == "Pérez, Gil"


@pytest.mark.parametrize(
    "header",
    ["identificador,nombre,apellidos", "identificador,nombre,apellidos,correo,extra", "a,b,c,d"],
)
def test_rejects_a_wrong_header(header: str) -> None:
    assert parse(f"{header}\nuvus1,Ana,Pérez,ana@example.com\n") == (
        [],
        [(None, None, "bad_header")],
    )


@pytest.mark.parametrize("text", ["", "  \n\n", f"{HEADER}\n", f"{HEADER}\n\n,,,\n"])
def test_rejects_a_file_without_records(text: str) -> None:
    assert parse(text) == ([], [(None, None, "empty")])


def test_rejects_non_utf8_and_oversized_files() -> None:
    assert parse_students_csv(b"\xff\xfe\x00bad")[1][0].code == "not_utf8"
    assert parse_students_csv(b"x" * (MAX_BYTES + 1))[1][0].code == "too_large"


def test_rejects_more_rows_than_allowed() -> None:
    lines = [f"u{i},Ana,Pérez,u{i}@example.com" for i in range(MAX_ROWS + 1)]

    assert parse(HEADER + "\n" + "\n".join(lines)) == ([], [(None, None, "too_many_rows")])


def test_reports_every_error_with_its_row() -> None:
    text = (
        f"{HEADER}\n"
        "uvus1,,Pérez,ana@example.com\n"  # 2: blank name
        "uvus2,Luis,Gil,not-an-email\n"  # 3: invalid email
        "uvus3,Eva,Gil\n"  # 4: missing column
        f"{'x' * 256},Eva,Gil,eva@example.com\n"  # 5: too long
        "uvus5,Eva,Gil,eva2@example.com\n"  # 6: valid
    )

    rows, errors = parse(text)

    assert rows == [(6, "uvus5")]
    assert errors == [
        (2, "first_name", "required"),
        (3, "email", "invalid_email"),
        (4, None, "bad_columns"),
        (5, "identifier", "too_long"),
    ]


def test_detects_duplicates_inside_the_file() -> None:
    text = (
        f"{HEADER}\n"
        "uvus1,Ana,Pérez,ana@example.com\n"
        "uvus1,Luis,Gil,luis@example.com\n"  # 3: same identifier
        "uvus3,Eva,Gil,ANA@example.com\n"  # 4: same email, other case
    )

    assert parse(text) == (
        [(2, "uvus1")],
        [(3, "identifier", "duplicate_in_file"), (4, "email", "duplicate_in_file")],
    )


def test_errors_carry_the_data_of_their_record() -> None:
    text = f"{HEADER}\nuvus1,,Pérez,ana@example.com\nuvus2,Luis,Gil,not-an-email\nuvus3,Eva,Gil\n"

    _, errors = parse_students_csv(text.encode())

    assert [(e.identifier, e.email) for e in errors] == [
        ("uvus1", "ana@example.com"),
        ("uvus2", "not-an-email"),
        (None, None),  # malformed row: its data cannot be told apart
    ]
