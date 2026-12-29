import io
import re
import zipfile
from pathlib import PurePosixPath

from app.modules.test_case.schemas import (
    MAX_CASES,
    MAX_TEXT_BYTES,
    MAX_TOTAL_BYTES,
    ArchiveError,
    TestCaseIn,
)

INPUT_SUFFIX = ".in"
OUTPUT_SUFFIX = ".out"
MAX_ARCHIVE_ENTRIES = 10 * MAX_CASES


def _file_error(code: str) -> tuple[list[TestCaseIn], list[ArchiveError]]:
    return [], [ArchiveError(file=None, code=code)]


def _natural(name: str) -> str:
    return re.sub(r"[0-9]+", lambda digits: digits[0].zfill(20), name)


def _is_metadata(path: PurePosixPath) -> bool:
    return "__MACOSX" in path.parts or path.name in {".DS_Store", "Thumbs.db"}


def _read(archive: zipfile.ZipFile, entry: zipfile.ZipInfo) -> tuple[str, str | None, int]:
    if entry.flag_bits & 0x1:
        return "", "encrypted", 0
    if entry.compress_type not in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED}:
        return "", "corrupt", 0
    if entry.file_size > MAX_TEXT_BYTES:
        return "", "too_large", 0
    try:
        with archive.open(entry) as stream:
            raw = stream.read(MAX_TEXT_BYTES + 1)
    except Exception:
        return "", "corrupt", 0
    if len(raw) > MAX_TEXT_BYTES:
        return "", "too_large", len(raw)
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return "", "not_utf8", len(raw)
    if "\x00" in text:
        return "", "not_utf8", len(raw)
    if entry.filename.lower().endswith(OUTPUT_SUFFIX) and not text.strip():
        return "", "blank_output", len(raw)
    return text, None, len(raw)


def parse_cases_zip(content: bytes) -> tuple[list[TestCaseIn], list[ArchiveError]]:
    if len(content) > MAX_TOTAL_BYTES:
        return _file_error("archive_too_large")
    try:
        archive = zipfile.ZipFile(io.BytesIO(content))
    except (zipfile.BadZipFile, ValueError, NotImplementedError):
        return _file_error("not_zip")

    with archive:
        entries = [
            (PurePosixPath(entry.filename), entry)
            for entry in archive.infolist()
            if not entry.is_dir()
        ]
        entries = [(path, entry) for path, entry in entries if not _is_metadata(path)]
        if not entries:
            return _file_error("empty")
        if len(entries) > MAX_ARCHIVE_ENTRIES:
            return _file_error("too_many_cases")
        input_stems: set[str] = set()
        output_stems: set[str] = set()
        for path, _ in entries:
            suffix, stem = path.suffix.lower(), str(path.with_suffix(""))
            if suffix == INPUT_SUFFIX:
                input_stems.add(stem)
            elif suffix == OUTPUT_SUFFIX:
                output_stems.add(stem)
        if len(input_stems) > MAX_CASES or len(output_stems) > MAX_CASES:
            return _file_error("too_many_cases")
        if sum(entry.file_size for _, entry in entries) > MAX_TOTAL_BYTES:
            return _file_error("archive_too_large")

        texts: dict[str, dict[str, str]] = {INPUT_SUFFIX: {}, OUTPUT_SUFFIX: {}}
        names: dict[tuple[str, str], str] = {}
        errors: list[ArchiveError] = []
        total_bytes = 0
        for path, entry in entries:
            suffix, stem = path.suffix.lower(), str(path.with_suffix(""))
            if suffix not in texts:
                errors.append(ArchiveError(file=entry.filename, code="unexpected_file"))
                continue
            if (stem, suffix) in names:
                errors.append(ArchiveError(file=entry.filename, code="duplicated"))
                continue
            names[stem, suffix] = entry.filename
            text, error, size = _read(archive, entry)
            total_bytes += size
            if total_bytes > MAX_TOTAL_BYTES:
                return _file_error("archive_too_large")
            if error:
                errors.append(ArchiveError(file=entry.filename, code=error))
            texts[suffix][stem] = text

    inputs, outputs = texts[INPUT_SUFFIX], texts[OUTPUT_SUFFIX]
    errors += [
        ArchiveError(file=names[stem, INPUT_SUFFIX], code="missing_output")
        for stem in inputs.keys() - outputs.keys()
    ]
    errors += [
        ArchiveError(file=names[stem, OUTPUT_SUFFIX], code="missing_input")
        for stem in outputs.keys() - inputs.keys()
    ]
    if errors:
        return [], sorted(errors, key=lambda e: _natural(e.file or ""))
    return [
        TestCaseIn(input=inputs[stem], expected_output=outputs[stem])
        for stem in sorted(inputs, key=_natural)
    ], []
