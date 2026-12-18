import logging
import hashlib
import os
import tempfile
from pathlib import Path
from uuid import UUID, uuid4, uuid5, NAMESPACE_URL

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.models.study import Conversation, Document, DocumentChunk, Quiz, Subject, User
from app.schemas.library import ChunkResponse, DocumentResponse, LibraryOverview
from app.services.library import owned_document, owned_subject
from app.services.pdf_processing import extract_pdf, prepare_chunks, pdf_page_bytes
from app.services.storage import document_path, safe_title, storage_root
from app.services.document_processing import process_document

router = APIRouter(tags=["documents"])
logger = logging.getLogger(__name__)


def incoming_directory() -> Path:
    root = storage_root()
    work = (root / ".incoming").resolve()
    if not work.is_relative_to(root) or work != root / ".incoming":
        raise HTTPException(503, "Thư mục lưu trữ chưa được cấu hình an toàn.")
    work.mkdir(exist_ok=True)
    return work


@router.get("/library/overview", response_model=LibraryOverview)
def overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    recent_documents = db.scalars(
        select(Document)
        .where(Document.user_id == user.id)
        .order_by(Document.created_at.desc(), Document.id)
        .limit(5)
    ).all()
    return LibraryOverview(
        subject_count=db.scalar(select(func.count()).select_from(Subject).where(Subject.user_id == user.id)) or 0,
        document_count=db.scalar(select(func.count()).select_from(Document).where(Document.user_id == user.id)) or 0,
        ready_document_count=db.scalar(select(func.count()).select_from(Document).where(Document.user_id == user.id, Document.status == "ready")) or 0,
        recent_documents=[document_response(db, document) for document in recent_documents],
    )


def document_response(db: Session, document: Document) -> DocumentResponse:
    chunk_count, embedded_count = db.execute(
        select(
            func.count(DocumentChunk.id),
            func.count(DocumentChunk.embedding),
        ).where(
            DocumentChunk.document_id == document.id,
            DocumentChunk.user_id == document.user_id,
        )
    ).one()
    return DocumentResponse.model_validate(document).model_copy(
        update={
            "chunk_count": int(chunk_count),
            "embedded_chunk_count": int(embedded_count),
        }
    )


@router.get("/documents", response_model=list[DocumentResponse])
def list_documents(subject_id: UUID | None = None, limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    statement = (
        select(
            Document,
            func.count(DocumentChunk.id),
            func.count(DocumentChunk.embedding),
        )
        .outerjoin(
            DocumentChunk,
            (DocumentChunk.document_id == Document.id)
            & (DocumentChunk.user_id == user.id),
        )
        .where(Document.user_id == user.id)
        .group_by(Document.id)
    )
    if subject_id is not None:
        owned_subject(db, subject_id, user.id)
        statement = statement.where(Document.subject_id == subject_id)
    rows = db.execute(
        statement.order_by(Document.created_at.desc(), Document.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return [
        DocumentResponse.model_validate(document).model_copy(
            update={
                "chunk_count": int(chunk_count),
                "embedded_chunk_count": int(embedded_count),
            }
        )
        for document, chunk_count, embedded_count in rows
    ]


@router.get("/subjects/{subject_id}/documents", response_model=list[DocumentResponse])
def list_subject_documents(subject_id: UUID, limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return list_documents(subject_id, limit, offset, user, db)


@router.post("/subjects/{subject_id}/documents", response_model=DocumentResponse, status_code=201)
def upload_document(subject_id: UUID, file: UploadFile = File(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owned_subject(db, subject_id, user.id)
    document_id = uuid4()
    relative = f"{user.id.hex}/{document_id.hex}.pdf"
    staging: Path | None = None
    final: Path | None = None
    final_created = False
    completed = False
    digest = hashlib.sha256()
    try:
        with tempfile.NamedTemporaryFile(dir=incoming_directory(), suffix=".pdf", delete=False) as output:
            staging = Path(output.name)
            size = 0
            while block := file.file.read(64 * 1024):
                size += len(block)
                if size > settings.pdf_max_bytes:
                    raise HTTPException(413, f"PDF vượt giới hạn {settings.pdf_max_bytes // (1024 * 1024)} MB.")
                if size == len(block) and not block.startswith(b"%PDF-"):
                    raise HTTPException(415, "Nội dung file không có định dạng PDF hợp lệ.")
                output.write(block)
                digest.update(block)
        if size == 0:
            raise HTTPException(422, "File PDF trống.")
        # Stable identity for new uploads: retrying identical bytes in the same
        # owner's subject returns the existing document/chunks, including after
        # restart. Legacy documents are never merged or rewritten.
        document_id=uuid5(NAMESPACE_URL,f"studyai:pdf:{user.id}:{subject_id}:{digest.hexdigest()}")
        relative=f"{user.id.hex}/{document_id.hex}.pdf"
        owned_subject(db,subject_id,user.id,lock=True)
        existing=db.scalar(select(Document).where(Document.id==document_id,Document.user_id==user.id,Document.subject_id==subject_id))
        if existing is not None:
            if not document_path(existing.storage_path,user.id).is_file():
                raise HTTPException(409,"PDF đã có dữ liệu nhưng thiếu file lưu trữ; chưa ghi đè. Cần kiểm tra bộ lưu trữ.")
            return document_response(db,existing)
        parsed = extract_pdf(staging, settings.pdf_max_pages, settings.pdf_processing_timeout_seconds)
        chunks = prepare_chunks(parsed["pages"])
        # Recheck ownership under a lock after processing, preventing a race with subject deletion.
        owned_subject(db, subject_id, user.id, lock=True)
        final = document_path(relative, user.id)
        final.parent.mkdir(parents=True, exist_ok=True)
        final = document_path(relative, user.id)
        document = Document(id=document_id, subject_id=subject_id, user_id=user.id,
            title=safe_title(file.filename), storage_path=relative, mime_type="application/pdf", size_bytes=size,
            page_count=parsed["page_count"], status="ready" if chunks else "failed",
            processing_error=None if chunks else "PDF không có văn bản trích xuất được. Có thể là bản scan; cần OCR (chưa hỗ trợ).")
        db.add(document)
        db.flush()
        db.add_all([DocumentChunk(document_id=document_id, user_id=user.id, **chunk) for chunk in chunks])
        db.flush()
        # Exclusive creation prevents replacing any existing file, even on name collision.
        with final.open("xb") as output, staging.open("rb") as source:
            final_created = True
            while block := source.read(64 * 1024):
                output.write(block)
            output.flush()
            os.fsync(output.fileno())
        db.commit()
        completed = True
        db.refresh(document)
        return DocumentResponse.model_validate(document).model_copy(
            update={"chunk_count": len(chunks), "embedded_chunk_count": 0}
        )
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Quan hệ dữ liệu đã thay đổi; hãy tải lại môn học và thử lại.") from None
    except OSError:
        db.rollback()
        raise HTTPException(503, "Không thể ghi file vào bộ lưu trữ. Vui lòng thử lại.") from None
    finally:
        file.file.close()
        if staging is not None:
            try:
                staging.unlink(missing_ok=True)
            except OSError:
                logger.warning("Staging file requires cleanup; document_id=%s", document_id)
        if final_created and not completed and final is not None:
            # A failed commit acknowledgement is ambiguous: preserve the file if DB is unavailable.
            db.rollback()
            try:
                exists = db.scalar(select(Document.id).where(Document.id == document_id))
                if exists is None:
                    final.unlink(missing_ok=True)
            except (SQLAlchemyError, OSError):
                logger.warning("Upload needs reconciliation; document_id=%s", document_id)


@router.get("/documents/{document_id}", response_model=DocumentResponse)
def get_document(document_id: UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return document_response(db, owned_document(db, document_id, user.id))


@router.post("/documents/{document_id}/process", response_model=DocumentResponse)
def prepare_existing_document(document_id: UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return document_response(db, process_document(db, user_id=user.id, document_id=document_id))


@router.get("/documents/{document_id}/chunks", response_model=list[ChunkResponse])
def get_chunks(document_id: UUID, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0),
               page: int | None = Query(None, ge=1), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    document = owned_document(db, document_id, user.id)
    query = select(DocumentChunk).where(DocumentChunk.document_id == document_id, DocumentChunk.user_id == user.id)
    if page is not None:
        if document.page_count is not None and page > document.page_count:
            raise HTTPException(422, "Trang nguồn không nằm trong PDF.")
        query = query.where(DocumentChunk.page_start == page, DocumentChunk.page_end == page)
    return db.scalars(query.order_by(DocumentChunk.chunk_index).offset(offset).limit(limit)).all()


@router.get("/documents/{document_id}/file")
def download_document(document_id: UUID, page: int | None = Query(None, ge=1, le=100), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    document = owned_document(db, document_id, user.id)
    path = document_path(document.storage_path, user.id)
    if not path.is_file():
        raise HTTPException(404, "File PDF không còn trong bộ lưu trữ.")
    if page is not None:
        if document.page_count is not None and page > document.page_count:
            raise HTTPException(422, "Trang nguồn không nằm trong PDF.")
        content = pdf_page_bytes(path,page,settings.pdf_max_pages,settings.pdf_max_bytes,settings.pdf_processing_timeout_seconds)
        return Response(content, media_type='application/pdf', headers={
            'Content-Disposition': f'inline; filename="studyai-page-{page}.pdf"',
            'X-StudyAI-Source-Page': str(page), 'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, no-store'})
    return FileResponse(path, media_type="application/pdf", filename=f"{document.title}.pdf",
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"})


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(document_id: UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    document = owned_document(db, document_id, user.id, lock=True)
    if db.scalar(select(Quiz.id).where(Quiz.document_id == document_id).limit(1)) or db.scalar(select(Conversation.id).where(Conversation.document_id == document_id).limit(1)):
        raise HTTPException(409, "Tài liệu đang có bài luyện hoặc hội thoại. Chưa xóa để bảo toàn lịch sử học tập.")
    original = document_path(document.storage_path, user.id)
    quarantine = incoming_directory() / f"{user.id.hex}.{document_id.hex}.{uuid4().hex}.deleted"
    moved = False
    committed = False
    try:
        # Never delete history implicitly. Existing FK constraints still protect concurrent references.
        db.execute(delete(Document).where(Document.id == document_id, Document.user_id == user.id))
        db.flush()
        if original.exists():
            original.rename(quarantine)
            moved = True
        db.commit()
        committed = True
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Tài liệu có dữ liệu liên quan; chưa thể xóa.") from None
    except OSError:
        db.rollback()
        raise HTTPException(503, "Không thể thay đổi file lưu trữ; tài liệu chưa được xóa.") from None
    finally:
        if moved and not committed:
            db.rollback()
            try:
                still_exists = db.scalar(select(Document.id).where(Document.id == document_id))
                if still_exists is not None and not original.exists():
                    quarantine.rename(original)
            except (SQLAlchemyError, OSError):
                logger.warning("Deletion needs reconciliation; document_id=%s", document_id)
        if moved and committed:
            try:
                quarantine.unlink(missing_ok=True)
            except OSError:
                logger.warning("Quarantined file requires cleanup; document_id=%s", document_id)
    return Response(status_code=204)
