"""No database connections: actual parser, temporary files and new processes."""

import hashlib
import os
import subprocess
import sys
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.core.config import BACKEND_DIR
from app.services.pdf_processing import extract_pdf, prepare_chunks
from testing.pdf_fixture import pdf_bytes


def test_extract_real_text_and_source_page_without_a_database(tmp_path):
    path = tmp_path / "lecture.pdf"
    path.write_bytes(pdf_bytes("StudyAI actual PDF text extraction."))
    result = extract_pdf(path, 10, 30)
    assert result["page_count"] == 1
    assert "StudyAI actual PDF text extraction." in result["pages"][0]
    chunks = prepare_chunks(result["pages"])
    assert chunks[0]["page_start"] == chunks[0]["page_end"] == 1
    assert not path.with_suffix(".result.json").exists()


def test_scan_does_not_invent_text_and_corrupt_file_is_rejected(tmp_path):
    path = tmp_path / "scan.pdf"
    path.write_bytes(pdf_bytes(None))
    parsed = extract_pdf(path, 10, 30)
    assert parsed["page_count"] == 1 and prepare_chunks(parsed["pages"]) == []
    path.write_bytes(b"%PDF-1.7\ncorrupt")
    with pytest.raises(HTTPException) as error:
        extract_pdf(path, 10, 30)
    assert error.value.status_code == 422
    assert not path.with_suffix(".result.json").exists()


def test_storage_file_survives_two_fresh_processes_and_different_cwd(tmp_path):
    owner = uuid4()
    relative = f"{owner.hex}/{uuid4().hex}.pdf"
    raw = pdf_bytes("Persistent storage fixture.")
    environment = {**os.environ, "STORAGE_DIR": str(tmp_path / "storage"), "PYTHONPATH": str(BACKEND_DIR)}
    write_code = "from uuid import UUID; import sys; from app.services.storage import document_path; p=document_path(sys.argv[1],UUID(sys.argv[2])); p.parent.mkdir(parents=True,exist_ok=True); p.write_bytes(sys.stdin.buffer.read())"
    subprocess.run([sys.executable, "-c", write_code, relative, str(owner)], input=raw, env=environment, cwd=BACKEND_DIR, check=True, capture_output=True, timeout=20)
    read_code = "from uuid import UUID; import sys,hashlib; from app.services.storage import document_path; print(hashlib.sha256(document_path(sys.argv[1],UUID(sys.argv[2])).read_bytes()).hexdigest())"
    result = subprocess.run([sys.executable, "-c", read_code, relative, str(owner)], env=environment, cwd=tmp_path, check=True, capture_output=True, text=True, timeout=20)
    assert result.stdout.strip() == hashlib.sha256(raw).hexdigest()
    # This proves filesystem persistence, not HTTP/metadata persistence across a server restart.
