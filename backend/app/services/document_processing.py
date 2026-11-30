"""Idempotent preparation of existing PDFs, without replacing existing chunk IDs."""

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.study import DocumentChunk
from app.services.library import owned_document
from app.services.pdf_processing import extract_pdf
from app.services.storage import document_path
from app.services.text_chunking import prepare_chunks


def process_document(db: Session, *, user_id: UUID, document_id: UUID):
    document = owned_document(db, document_id, user_id, lock=True)
    count = db.scalar(select(func.count(DocumentChunk.id)).where(
        DocumentChunk.document_id == document.id, DocumentChunk.user_id == user_id,
    ))
    if count:
        # Preserve citations, vectors and IDs even when processing is requested twice.
        return document
    path = document_path(document.storage_path, user_id)
    if not path.is_file():
        raise HTTPException(404, "File PDF không còn trong bộ lưu trữ.")
    # Different requests/documents never share an extraction result file: the row
    # lock serializes attempts to prepare this document.
    try:
        document.status = "processing"
        parsed = extract_pdf(path, settings.pdf_max_pages, settings.pdf_processing_timeout_seconds)
        chunks = prepare_chunks(parsed["pages"])
        db.add_all([DocumentChunk(document_id=document.id, user_id=user_id, **chunk) for chunk in chunks])
        document.page_count = parsed["page_count"]
        document.status = "ready" if chunks else "failed"
        document.processing_error = None if chunks else "PDF không có văn bản trích xuất được. Có thể là bản scan; cần OCR (chưa hỗ trợ)."
        db.commit()
    except HTTPException as error:
        db.rollback()
        # A failed parse is visible, while existing chunk data is never replaced.
        if error.status_code == 422:
            document = owned_document(db, document_id, user_id, lock=True)
            document.status = "failed"
            document.processing_error = str(error.detail)
            db.commit()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise
    db.refresh(document)
    return document
