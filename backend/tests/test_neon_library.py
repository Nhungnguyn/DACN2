"""Existing Neon schema only; all database writes use the rollback fixture."""

import io
import os
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from test_neon_auth_integration import neon_client  # noqa: F401
from app.core.config import settings
from app.models.study import Document, DocumentChunk, Quiz, Subject

pytestmark = pytest.mark.skipif(os.getenv("STUDYAI_RUN_NEON_AUTH") != "1", reason="Opt-in Neon integration test")


def pdf_bytes(text: str | None = "StudyAI database testing text.") -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    if text:
        page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})})})
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode("ascii"))
        page[NameObject("/Contents")] = writer._add_object(stream)
    result = io.BytesIO()
    writer.write(result)
    return result.getvalue()


@pytest.fixture
def library_client(neon_client, tmp_path, monkeypatch):
    client, db = neon_client
    monkeypatch.setattr(settings, "storage_dir", tmp_path)
    response = client.post("/auth/register", json={"email": f"library-{uuid4().hex}@example.com", "display_name": "Library integration test", "password": "Library-test-password-2026!"})
    assert response.status_code == 201
    client.headers["Authorization"] = f"Bearer {response.json()['access_token']}"
    yield client, db, tmp_path, response.json()["user"]["id"]


def subject(client, name="Database"):
    response = client.post("/subjects", json={"name": name, "description": "Test subject", "color": "#256B59"})
    assert response.status_code == 201
    return response.json()


def test_multi_demo_inspects_two_owned_pdfs_on_neon_without_provider_calls(library_client):
    from fastapi import HTTPException
    from testing.gemini_demo import DemoScope
    from testing.gemini_multi_ledger import MultiLedger

    client, db, root, owner_id = library_client
    owner = UUID(owner_id)
    sid = subject(client)["id"]
    ledger = MultiLedger(root / "fixture-approvals.sqlite3", "rolled-back-fixtures", initialize=True)
    fingerprints = []
    for name, content in (("Alpha", "Fictitious lab code: ALPHA-123."), ("Beta", "Fictitious lab code: BETA-456.")):
        response = client.post(f"/subjects/{sid}/documents", files={"file": (f"{name}.pdf", pdf_bytes(content), "application/pdf")})
        assert response.status_code == 201
        did = UUID(response.json()["id"])
        scope, metadata = DemoScope.inspect(db, owner, did, root)
        assert metadata["chunks"] == 1 and metadata["embedded"] == 0
        ledger.approve(scope, "fixture-only", 2, 2)
        assert ledger.document(owner, did)[0] == scope
        with pytest.raises(HTTPException) as denied:
            ledger.document(uuid4(), did)
        assert denied.value.status_code == 403
        fingerprints.append(scope.pdf_sha256)
    assert fingerprints[0] != fingerprints[1]
    assert ledger.status()["remaining"] == {"embedding": 120, "chat": 80}


def test_subject_crud_validation_and_account_ownership(library_client):
    client, db, _, owner_id = library_client
    created = subject(client)
    sid = created["id"]
    row = db.get(Subject, UUID(sid))
    assert str(row.user_id) == owner_id
    assert client.get(f"/subjects/{sid}").json()["name"] == "Database"
    assert any(item["id"] == sid for item in client.get("/subjects").json())
    assert client.patch(f"/subjects/{sid}", json={"name": "Updated", "description": None}).json()["name"] == "Updated"
    assert client.patch(f"/subjects/{sid}", json={"name": None}).status_code == 422
    assert client.patch(f"/subjects/{sid}", json={}).status_code == 422
    assert client.post("/subjects", json={"name": " "}).status_code == 422
    assert client.post("/subjects", json={"name": "Updated"}).status_code == 409
    other = client.post("/auth/register", json={"email": f"other-{uuid4().hex}@example.com", "display_name": "Other", "password": "Other-test-password-2026!"}).json()
    client.headers["Authorization"] = f"Bearer {other['access_token']}"
    assert client.get(f"/subjects/{sid}").status_code == 404
    assert client.patch(f"/subjects/{sid}", json={"name": "Intrusion"}).status_code == 404
    assert client.delete(f"/subjects/{sid}").status_code == 404
    assert client.get("/subjects").json() == []
    assert db.get(Subject, UUID(sid)).name == "Updated"


def test_upload_extract_download_delete_and_subject_fk_safety(library_client):
    client, db, root, _ = library_client
    sid = subject(client)["id"]
    raw = pdf_bytes()
    response = client.post(f"/subjects/{sid}/documents", files={"file": ("../../lecture.pdf", raw, "application/octet-stream")})
    assert response.status_code == 201, response.json()
    data = response.json()
    did = data["id"]
    assert data["status"] == "ready" and data["page_count"] == 1
    assert data["title"] == "lecture"
    assert "storage_path" not in data
    document = db.get(Document, UUID(did))
    assert (root / document.storage_path).read_bytes() == raw
    chunks = db.scalars(select(DocumentChunk).where(DocumentChunk.document_id == document.id)).all()
    assert chunks and "StudyAI" in chunks[0].text
    assert chunks[0].embedding is None and chunks[0].page_start == 1
    assert client.get(f"/documents/{did}/chunks").json()[0]["text"] == chunks[0].text
    assert client.get(f"/documents/{did}/file").content == raw
    assert client.get(f"/subjects/{sid}/documents").json()[0]["id"] == did
    assert client.get("/library/overview").json()["document_count"] == 1
    assert client.delete(f"/subjects/{sid}").status_code == 409
    path = root / document.storage_path
    assert client.delete(f"/documents/{did}").status_code == 204
    assert not path.exists()
    assert db.scalar(select(func.count()).select_from(DocumentChunk).where(DocumentChunk.document_id == UUID(did))) == 0
    assert client.delete(f"/subjects/{sid}").status_code == 204
    assert client.get(f"/subjects/{sid}").status_code == 404


def test_account_b_cannot_access_account_a_pdf(library_client):
    client, db, root, _ = library_client
    sid = subject(client)["id"]
    uploaded = client.post(f"/subjects/{sid}/documents", files={"file": ("a.pdf", pdf_bytes(), "application/pdf")})
    assert uploaded.status_code == 201
    did = uploaded.json()["id"]
    other = client.post("/auth/register", json={"email": f"foreign-{uuid4().hex}@example.com", "display_name": "B", "password": "Foreign-test-password-2026!"}).json()
    client.headers["Authorization"] = f"Bearer {other['access_token']}"
    for endpoint in [f"/documents/{did}", f"/documents/{did}/chunks", f"/documents/{did}/file", f"/subjects/{sid}/documents"]:
        assert client.get(endpoint).status_code == 404
    assert client.delete(f"/documents/{did}").status_code == 404
    assert client.post(f"/subjects/{sid}/documents", files={"file": ("b.pdf", pdf_bytes(), "application/pdf")}).status_code == 404
    assert client.get("/documents").json() == []
    assert len(list(root.rglob("*.pdf"))) == 1


def test_wrong_empty_corrupt_oversized_files_leave_no_document(library_client, monkeypatch):
    client, db, root, _ = library_client
    sid = subject(client)["id"]
    for raw, expected in [(b"not PDF", 415), (b"", 422), (b"%PDF-1.7\nbroken file", 422)]:
        response = client.post(f"/subjects/{sid}/documents", files={"file": ("spoofed.pdf", raw, "application/pdf")})
        assert response.status_code == expected
    monkeypatch.setattr(settings, "pdf_max_bytes", 1024)
    assert client.post(f"/subjects/{sid}/documents", files={"file": ("large.pdf", b"%PDF-" + b"x" * 2048, "application/pdf")}).status_code == 413
    assert client.post(f"/subjects/{sid}/documents", files={"file": ("huge.pdf", b"x" * (2 * 1024 * 1024), "application/pdf")}).status_code == 413
    assert db.scalar(select(func.count()).select_from(Document).where(Document.subject_id == UUID(sid))) == 0
    assert not list(root.rglob("*.pdf"))


def test_blank_pdf_is_kept_with_explicit_ocr_status(library_client):
    client, _, _, _ = library_client
    sid = subject(client)["id"]
    response = client.post(f"/subjects/{sid}/documents", files={"file": ("scan.pdf", pdf_bytes(None), "application/pdf")})
    assert response.status_code == 201
    assert response.json()["status"] == "failed"
    assert "OCR" in response.json()["processing_error"]
    assert client.get(f"/documents/{response.json()['id']}/chunks").json() == []


def test_encrypted_and_excess_page_pdf_are_rejected(library_client, monkeypatch):
    client, db, root, _ = library_client
    sid = subject(client)["id"]
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    writer.encrypt("test-only-pdf-password", algorithm="RC4-128")
    encrypted = io.BytesIO()
    writer.write(encrypted)
    response = client.post(f"/subjects/{sid}/documents", files={"file": ("locked.pdf", encrypted.getvalue(), "application/pdf")})
    assert response.status_code == 422
    writer = PdfWriter()
    for _ in range(2):
        writer.add_blank_page(width=612, height=792)
    oversized_pages = io.BytesIO()
    writer.write(oversized_pages)
    monkeypatch.setattr(settings, "pdf_max_pages", 1)
    response = client.post(f"/subjects/{sid}/documents", files={"file": ("pages.pdf", oversized_pages.getvalue(), "application/pdf")})
    assert response.status_code == 422
    assert db.scalar(select(func.count()).select_from(Document).where(Document.subject_id == UUID(sid))) == 0
    assert not list(root.rglob("*.pdf"))


def test_related_quiz_prevents_document_deletion(library_client):
    client, db, root, owner_id = library_client
    sid = subject(client)["id"]
    response = client.post(f"/subjects/{sid}/documents", files={"file": ("quiz.pdf", pdf_bytes(), "application/pdf")})
    assert response.status_code == 201
    did = UUID(response.json()["id"])
    db.add(Quiz(user_id=UUID(owner_id), document_id=did, title="Preserve this quiz", question_count=1))
    db.commit()
    assert client.delete(f"/documents/{did}").status_code == 409
    assert db.get(Document, did) is not None
    assert len(list(root.rglob("*.pdf"))) == 1


def test_file_write_failure_rolls_back_metadata(library_client, monkeypatch):
    client, db, root, _ = library_client
    sid = subject(client)["id"]
    original_open = Path.open

    def fail_write(path, mode="r", *args, **kwargs):
        if mode == "xb":
            raise OSError("Simulated storage failure")
        return original_open(path, mode, *args, **kwargs)

    monkeypatch.setattr(Path, "open", fail_write)
    result = client.post(f"/subjects/{sid}/documents", files={"file": ("fail.pdf", pdf_bytes(), "application/pdf")})
    assert result.status_code == 503
    assert db.scalar(select(func.count()).select_from(Document).where(Document.subject_id == UUID(sid))) == 0
    assert not list(root.rglob("*.pdf"))


def test_commit_failure_cleans_file_and_rolls_back_metadata(library_client, monkeypatch):
    client, db, root, _ = library_client
    sid = subject(client)["id"]

    def fail_commit():
        raise SQLAlchemyError("Simulated commit failure")

    monkeypatch.setattr(db, "commit", fail_commit)
    result = client.post(f"/subjects/{sid}/documents", files={"file": ("fail.pdf", pdf_bytes(), "application/pdf")})
    assert result.status_code == 503
    assert db.scalar(select(func.count()).select_from(Document).where(Document.subject_id == UUID(sid))) == 0
    assert not list(root.rglob("*.pdf"))
