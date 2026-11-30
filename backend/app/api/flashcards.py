from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.models.flashcards import Flashcard, FlashcardDeck, FlashcardReview
from app.models.study import User
from app.schemas.flashcards import CardInput, CardResponse, CardUpdate, DeckCreate, DeckResponse, DeckUpdate, FlashcardStatus, ReviewInput, ReviewResponse, SuggestionRequest, SuggestionResponse, WeaknessResponse
from app.services import flashcards as service
from app.services.learning_statistics import weaknesses
from app.services.library import owned_subject

router = APIRouter(prefix="/flashcards", tags=["flashcards"])
Database = Annotated[Session, Depends(get_db)]


def feature_user(user: Annotated[User, Depends(get_current_user)]):
    if not settings.flashcards_enabled:
        raise HTTPException(503, "Flashcard chưa được bật. Cần duyệt và áp dụng migration mới trước; dữ liệu hiện có vẫn giữ nguyên.")
    return user


Owner = Annotated[User, Depends(feature_user)]


@router.get("/status", response_model=FlashcardStatus)
def status(user: Annotated[User, Depends(get_current_user)]):
    ai_configured = bool(settings.ai_api_key and settings.ai_api_key.strip())
    return {"enabled":settings.flashcards_enabled,
        "ai_suggestions_enabled":settings.flashcards_enabled and settings.flashcards_ai_enabled and settings.ai_enabled and ai_configured,
        "message":"Flashcard đã được bật trong cấu hình backend." if settings.flashcards_enabled else "Flashcard đang tắt, chờ duyệt và áp dụng migration mới. Các chức năng môn học/PDF vẫn dùng bình thường."}


@router.get("/decks", response_model=list[DeckResponse])
def decks(user: Owner, db: Database, subject_id: UUID | None = None, limit: int = Query(50,ge=1,le=100), offset: int = Query(0,ge=0)):
    query = select(FlashcardDeck).where(FlashcardDeck.user_id == user.id)
    if subject_id is not None:
        owned_subject(db, subject_id, user.id)
        query = query.where(FlashcardDeck.subject_id == subject_id)
    return [service.deck_response(db, deck) for deck in db.scalars(query.order_by(FlashcardDeck.updated_at.desc(),FlashcardDeck.id).offset(offset).limit(limit)).all()]


@router.post("/decks", response_model=DeckResponse, status_code=201)
def create_deck(payload: DeckCreate, user: Owner, db: Database):
    return service.create_deck(db, user.id, payload)


@router.get("/decks/{deck_id}", response_model=DeckResponse)
def deck_detail(deck_id: UUID, user: Owner, db: Database):
    return service.deck_response(db, service.owned_deck(db,deck_id,user.id))


@router.patch("/decks/{deck_id}", response_model=DeckResponse)
def update_deck(deck_id: UUID, payload: DeckUpdate, user: Owner, db: Database):
    deck = service.owned_deck(db, deck_id, user.id, lock=True)
    deck.name, deck.description = payload.name, payload.description
    service.commit(db)
    db.refresh(deck)
    return service.deck_response(db, deck)


@router.delete("/decks/{deck_id}", status_code=204)
def delete_deck(deck_id: UUID, user: Owner, db: Database):
    service.owned_deck(db,deck_id,user.id,lock=True)
    try:
        db.execute(delete(FlashcardDeck).where(FlashcardDeck.id == deck_id, FlashcardDeck.user_id == user.id))
        service.commit(db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Bộ thẻ có thẻ đang được kế hoạch học tham chiếu; chưa xóa để giữ lịch sử. Hãy kiểm tra kế hoạch liên quan.") from None
    return Response(status_code=204)


@router.get("/cards", response_model=list[CardResponse])
def cards(user: Owner, db: Database, deck_id: UUID | None = None, due_only: bool = False, limit: int = Query(50,ge=1,le=100), offset: int = Query(0,ge=0)):
    query = select(Flashcard).where(Flashcard.user_id == user.id)
    if deck_id is not None:
        service.owned_deck(db,deck_id,user.id)
        query = query.where(Flashcard.deck_id == deck_id)
    if due_only:
        query = query.where(Flashcard.due_at <= datetime.now(timezone.utc))
    return db.scalars(query.order_by(Flashcard.due_at,Flashcard.id).offset(offset).limit(limit)).all()


@router.post("/decks/{deck_id}/cards", response_model=CardResponse, status_code=201)
def create_card(deck_id: UUID, payload: CardInput, user: Owner, db: Database):
    return service.create_card(db,user.id,deck_id,payload)


@router.get("/cards/{card_id}", response_model=CardResponse)
def card_detail(card_id: UUID, user: Owner, db: Database):
    return service.owned_card(db,card_id,user.id)


@router.patch("/cards/{card_id}", response_model=CardResponse)
def update_card(card_id: UUID, payload: CardUpdate, user: Owner, db: Database):
    return service.update_card(db,user.id,card_id,payload)


@router.delete("/cards/{card_id}", status_code=204)
def delete_card(card_id: UUID, user: Owner, db: Database):
    service.owned_card(db,card_id,user.id,lock=True)
    try:
        db.execute(delete(Flashcard).where(Flashcard.id == card_id,Flashcard.user_id == user.id))
        service.commit(db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Thẻ đang được kế hoạch học tham chiếu; chưa xóa để giữ lịch sử. Hãy kiểm tra kế hoạch liên quan.") from None
    return Response(status_code=204)


@router.post("/cards/{card_id}/reviews", response_model=ReviewResponse)
def review(card_id: UUID, payload: ReviewInput, user: Owner, db: Database):
    return service.review_card(db,user.id,card_id,payload)


@router.get("/reviews", response_model=list[ReviewResponse])
def history(user: Owner, db: Database, card_id: UUID | None = None, limit: int = Query(50,ge=1,le=100), offset: int = Query(0,ge=0)):
    query = select(FlashcardReview).where(FlashcardReview.user_id == user.id)
    if card_id is not None:
        service.owned_card(db,card_id,user.id)
        query = query.where(FlashcardReview.card_id == card_id)
    return db.scalars(query.order_by(FlashcardReview.reviewed_at.desc(),FlashcardReview.id).offset(offset).limit(limit)).all()


@router.post("/decks/{deck_id}/suggestions", response_model=SuggestionResponse)
def suggestions(deck_id: UUID, payload: SuggestionRequest, user: Owner, db: Database):
    return service.suggest_cards(db,user.id,deck_id,payload.count)


@router.get("/weaknesses", response_model=WeaknessResponse)
def learning_weaknesses(user: Owner, db: Database, subject_id: UUID | None = None):
    return weaknesses(db,user.id,subject_id)
