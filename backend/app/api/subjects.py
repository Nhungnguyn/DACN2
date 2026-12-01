from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import get_current_user, get_db
from app.models.study import Document, Subject, User
from app.schemas.library import SubjectCreate, SubjectResponse, SubjectUpdate
from app.services.library import commit_subject, owned_subject, subject_response

router = APIRouter(prefix="/subjects", tags=["subjects"])


@router.get("", response_model=list[SubjectResponse])
def list_subjects(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subjects = db.scalars(select(Subject).where(Subject.user_id == user.id).order_by(Subject.created_at.desc(), Subject.id).offset(offset).limit(limit)).all()
    counts = dict(db.execute(select(Document.subject_id, func.count()).where(
        Document.user_id == user.id, Document.subject_id.in_([subject.id for subject in subjects])
    ).group_by(Document.subject_id)).all()) if subjects else {}
    return [SubjectResponse.model_validate(subject).model_copy(update={"document_count": counts.get(subject.id, 0)}) for subject in subjects]


@router.post("", response_model=SubjectResponse, status_code=201)
def create_subject(payload: SubjectCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subject = Subject(user_id=user.id, **payload.model_dump())
    db.add(subject)
    commit_subject(db)
    db.refresh(subject)
    return subject_response(db, subject)


@router.get("/{subject_id}", response_model=SubjectResponse)
def get_subject(subject_id: UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return subject_response(db, owned_subject(db, subject_id, user.id))


@router.patch("/{subject_id}", response_model=SubjectResponse)
def update_subject(subject_id: UUID, payload: SubjectUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subject = owned_subject(db, subject_id, user.id, lock=True)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(subject, field, value)
    commit_subject(db)
    db.refresh(subject)
    return subject_response(db, subject)


@router.delete("/{subject_id}", status_code=204)
def delete_subject(subject_id: UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subject = owned_subject(db, subject_id, user.id, lock=True)
    count = db.scalar(select(func.count()).select_from(Document).where(Document.subject_id == subject_id))
    if count:
        raise HTTPException(409, "Môn học còn tài liệu. Hãy xóa tài liệu trước khi xóa môn học.")
    # SQL DELETE lets the deployed foreign-key constraints remain authoritative.
    from sqlalchemy import delete
    try:
        db.execute(delete(Subject).where(Subject.id == subject_id, Subject.user_id == user.id))
        commit_subject(db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Môn học đang được Flashcard, lộ trình hoặc dữ liệu học tập tham chiếu. Chưa xóa để giữ nguyên dữ liệu liên quan.") from None
    return Response(status_code=204)
