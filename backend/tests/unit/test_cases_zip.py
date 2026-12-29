import io
import struct
import tracemalloc
import zipfile

import pytest

from app.modules.test_case import zip_import
from app.modules.test_case.zip_import import parse_cases_zip


def make_zip(files: dict[str, str | bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return buffer.getvalue()


def errors_of(content: bytes) -> list[tuple[str | None, str]]:
    cases, errors = parse_cases_zip(content)
    assert cases == []
    return [(error.file, error.code) for error in errors]


def test_pairs_are_read_in_natural_order_and_private_by_default() -> None:
    cases, errors = parse_cases_zip(
        make_zip({"10.in": "j", "10.out": "J", "2.in": "b", "2.out": "B", "1.out": "A", "1.in": ""})
    )

    assert errors == []
    assert [(c.input, c.expected_output, c.is_public) for c in cases] == [
        ("", "A", False),
        ("b", "B", False),
        ("j", "J", False),
    ]


def test_folders_and_system_files_are_ignored() -> None:
    cases, errors = parse_cases_zip(
        make_zip(
            {
                "casos/": "",
                "casos/1.in": "1",
                "casos/1.OUT": "2",
                "casos/.DS_Store": b"\x00\xff",
                "__MACOSX/casos/._1.in": b"\x00\xff",
            }
        )
    )

    assert errors == []
    assert [(c.input, c.expected_output) for c in cases] == [("1", "2")]


def test_byte_order_mark_is_removed() -> None:
    cases, _ = parse_cases_zip(make_zip({"1.in": b"\xef\xbb\xbf5", "1.out": "5"}))

    assert cases[0].input == "5"


def test_every_error_is_reported_and_no_case_is_returned() -> None:
    content = make_zip(
        {
            "1.in": "1",
            "1.out": "1",
            "7.in": "7",
            "8.out": "8",
            "9.in": b"\xff\xfe",
            "9.out": "9",
            "10.in": "10",
            "10.out": " \n",
            "leeme.txt": "hola",
        }
    )

    assert errors_of(content) == [
        ("7.in", "missing_output"),
        ("8.out", "missing_input"),
        ("9.in", "not_utf8"),
        ("10.out", "blank_output"),
        ("leeme.txt", "unexpected_file"),
    ]


def test_nul_characters_are_rejected() -> None:
    assert errors_of(make_zip({"1.in": b"a\x00", "1.out": "1"})) == [("1.in", "not_utf8")]


@pytest.mark.parametrize(
    ("content", "code"),
    [(b"", "not_zip"), (b"1,2,3", "not_zip"), (make_zip({}), "empty")],
)
def test_unusable_archives(content: bytes, code: str) -> None:
    assert errors_of(content) == [(None, code)]


def test_too_many_cases() -> None:
    files: dict[str, str | bytes] = {f"{n}.in": "1" for n in range(101)}
    files |= {f"{n}.out": "1" for n in range(101)}

    assert errors_of(make_zip(files)) == [(None, "too_many_cases")]


def test_oversized_file_is_rejected_by_its_declared_size() -> None:
    big = "a" * (zip_import.MAX_TEXT_BYTES + 1)

    assert errors_of(make_zip({"1.in": big, "1.out": "1"})) == [("1.in", "too_large")]


def test_zip_bomb_is_rejected_without_inflating() -> None:
    megabyte = "a" * zip_import.MAX_TEXT_BYTES
    files: dict[str, str | bytes] = {}
    for n in range(6):
        files |= {f"{n}.in": megabyte, f"{n}.out": megabyte}
    content = make_zip(files)

    assert len(content) < 100_000
    assert errors_of(content) == [(None, "archive_too_large")]


def test_corrupt_entry_is_reported() -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_STORED) as archive:
        archive.writestr("1.in", "entrada-original")
        archive.writestr("1.out", "1")
    content = buffer.getvalue().replace(b"entrada-original", b"entrada-alterada", 1)

    assert errors_of(content) == [("1.in", "corrupt")]


def test_encrypted_entry_is_reported() -> None:
    content = bytearray(make_zip({"1.in": "1", "1.out": "1"}))
    content[content.index(b"PK\x01\x02") + 8] |= 0x1

    assert errors_of(bytes(content)) == [("1.in", "encrypted")]


def test_spoofed_file_size_does_not_inflate_unbounded() -> None:
    content = bytearray(make_zip({"1.in": b"A" * (20 * 1024 * 1024), "1.out": "1"}))
    struct.pack_into("<I", content, 22, 10)
    struct.pack_into("<I", content, content.index(b"PK\x01\x02") + 24, 10)

    tracemalloc.start()
    try:
        errors = errors_of(bytes(content))
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()

    assert errors == [("1.in", "corrupt")]
    assert peak < 10 * 1024 * 1024


@pytest.mark.parametrize("compression", [zipfile.ZIP_BZIP2, zipfile.ZIP_LZMA])
def test_unsupported_compression_is_rejected_without_inflating(compression: int) -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression) as archive:
        archive.writestr("1.in", b"A" * (20 * 1024 * 1024))
        archive.writestr("1.out", "1")
    content = bytearray(buffer.getvalue())
    assert len(content) < 50_000
    struct.pack_into("<I", content, 22, 10)
    struct.pack_into("<I", content, content.index(b"PK\x01\x02") + 24, 10)

    tracemalloc.start()
    try:
        errors = errors_of(bytes(content))
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()

    assert errors == [("1.in", "corrupt"), ("1.out", "corrupt")]
    assert peak < 10 * 1024 * 1024


def test_unexpected_file_with_max_cases_is_reported_not_too_many_cases() -> None:
    files: dict[str, str | bytes] = {f"{n}.in": "1" for n in range(100)}
    files |= {f"{n}.out": "1" for n in range(100)}
    files["README.txt"] = "nota"

    assert errors_of(make_zip(files)) == [("README.txt", "unexpected_file")]
