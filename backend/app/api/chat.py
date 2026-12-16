from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models.study import User
from app.core.config import settings
from app.schemas.chat import (
    ChatAskRequest,
    ChatAskResponse,
    ChatMessageResponse,
    ConversationHistoryResponse,
    ConversationSummary,
    EmbeddingIndexResponse,
    AIStatusResponse,
)
from app.services.conversation_history import (
    conversation_messages,
    get_owned_conversation,
    list_owned_conversations,
)
from app.services.rag_chat import answer_question, index_document
from app.services.ai_provider import AIProviderError

router = APIRouter(tags=["AI chat"])


@router.get("/chat/status", response_model=AIStatusResponse)
def ai_status(request: Request, user: Annotated[User, Depends(get_current_user)]):
    configured = settings.ai_configured
    defense_status = getattr(request.app.state, "defense_gemini_status", None)
    try:
        unavailable_reason = defense_status(user) if defense_status else None
    except AIProviderError:
        unavailable_reason = "Không đọc được ngân sách của phiên Gemini."
    return {
        "enabled": settings.ai_enabled,
        "configured": configured,
        "automatic_indexing": getattr(request.app.state, "automatic_indexing", False),
        "subject_chat": getattr(request.app.state, "subject_chat", False),
        "unavailable_reason": unavailable_reason,
        "embedding_model": settings.embedding_model,
        "embedding_dimensions": settings.embedding_dimensions,
        "chat_model": settings.chat_model,
        "message": (
            "AI đang tắt; cần chủ dự án đồng ý mô hình và chi phí trước khi bật."
            if not settings.ai_enabled else
            "AI chưa được cấu hình API key trên backend."
            if not configured else
            "Gemini đã bật; quota và Free Tier phụ thuộc tài khoản Google AI Studio, backend không tự xác minh hoặc đổi provider khi hết quota."
            if settings.ai_provider == 'gemini' else
            "AI đã được bật; lập chỉ mục và hỏi đáp có thể phát sinh phí nhà cung cấp."
        ),
    }


@router.get(
    "/chat/conversations",
    response_model=list[ConversationSummary],
)
def list_conversations(
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    return list_owned_conversations(db, user.id, limit=limit, offset=offset)


@router.get(
    "/chat/conversations/{conversation_id}",
    response_model=ConversationHistoryResponse,
)
def get_conversation_history(
    conversation_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    conversation = get_owned_conversation(db, conversation_id, user.id)
    return {
        "id": conversation.id,
        "title": conversation.title or "Cuộc trò chuyện",
        "messages": conversation_messages(db, conversation, user.id),
    }


@router.post(
    "/chat/ask",
    response_model=ChatAskResponse,
    status_code=status.HTTP_200_OK,
)
def ask_question(
    payload: ChatAskRequest,
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    return answer_question(
        db,
        user=user,
        question=payload.question,
        document_id=payload.document_id,
        subject_id=payload.subject_id,
        conversation_id=payload.conversation_id,
        page_ranges=payload.page_ranges,
        topic=payload.topic,
        task_id=payload.task_id,
    )


@router.post(
    "/documents/{document_id}/index",
    response_model=EmbeddingIndexResponse,
)
def prepare_document_embeddings(
    document_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    return index_document(db, user=user, document_id=document_id)
