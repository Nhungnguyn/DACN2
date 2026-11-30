import logging
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.study import Document, Subject
from app.schemas.library import SubjectResponse

logger = logging.getLogger(__name__)


def owned_subject(db: Session, subject_id: UUID, user_id: UUID, *, lock: bool = False) -> Subject:
    statement = select(Subject).where(Subject.id == subject_id, Subject.user_id == user_id)
    if lock:
        statement = statement.with_for_update()
    subject = db.scalar(statement)
    if subject is None:
        raise HTTPException(404, "Không tìm thấy môn học.")
    return subject


def owned_document(db: Session, document_id: UUID, user_id: UUID, *, lock: bool = False) -> Document:
    statement = select(Document).where(Document.id == document_id, Document.user_id == user_id)
    if lock:
        statement = statement.with_for_update()
    document = db.scalar(statement)
    if document is None:
        raise HTTPException(404, "Không tìm thấy tài liệu.")
    return document


def subject_response(db: Session, subject: Subject) -> SubjectResponse:
    result = SubjectResponse.model_validate(subject)
    result.document_count = db.scalar(select(func.count()).select_from(Document).where(Document.subject_id == subject.id, Document.user_id == subject.user_id)) or 0
    return result


def commit_subject(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        constraint = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
        if constraint == "uq_subjects_user_name":
            raise HTTPException(409, "Bạn đã có môn học với tên này.") from None
        raise HTTPException(409, "Môn học đang có dữ liệu liên quan; thao tác chưa được thực hiện.") from None
