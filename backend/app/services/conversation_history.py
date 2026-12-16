import json
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.study import Conversation, Document, DocumentChunk, Message, Subject
from app.models.study_plans import StudyTask
from app.services.vector_retrieval import RetrievalScope, RetrievedChunk

SCOPE_METADATA_PREFIX = "studyai:scope:v1:"


def get_owned_conversation(
    db: Session, conversation_id: UUID, user_id: UUID, *, lock: bool = False
) -> Conversation:
    statement = (
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    if lock:
        statement = statement.with_for_update()
    conversation = db.scalar(statement)
    if conversation is None:
        raise HTTPException(404, "Không tìm thấy cuộc hội thoại.")
    return conversation


def conversation_scope(db: Session, conversation: Conversation) -> RetrievalScope:
    marker = db.scalar(
        select(Message.content)
        .where(
            Message.conversation_id == conversation.id,
            Message.role == "system",
            Message.content.startswith(SCOPE_METADATA_PREFIX),
        )
        .order_by(Message.created_at, Message.id)
        .limit(1)
    )
    if marker:
        try:
            metadata = json.loads(marker[len(SCOPE_METADATA_PREFIX) :])
            kind = metadata["kind"]
            identifier = UUID(metadata["id"])
            if kind in {"subject", "document"}:
                document_ids = metadata.get("document_ids")
                if document_ids is not None and (not isinstance(document_ids, list) or not document_ids or kind != "subject"):
                    raise ValueError("Invalid stored document scope")
                task_id = UUID(metadata["task_id"]) if kind == "document" and "task_id" in metadata else None
                return RetrievalScope(kind, identifier, None if document_ids is None else tuple(UUID(item) for item in document_ids),
                                      task_id=task_id)
        except (AttributeError, KeyError, TypeError, ValueError) as error:
            raise HTTPException(
                409, "Không thể đọc phạm vi của cuộc hội thoại."
            ) from error
    return RetrievalScope(kind="document", identifier=conversation.document_id)


def recent_messages(
    db: Session, conversation_id: UUID, *, limit: int = 10
) -> list[Message]:
    messages = db.scalars(
        select(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.role.in_(("user", "assistant")),
        )
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(limit)
    ).all()
    return list(reversed(messages))


def save_turn(
    db: Session,
    *,
    user_id: UUID,
    anchor_document_id: UUID,
    scope: RetrievalScope,
    question: str,
    answer: str,
    citations: list[RetrievedChunk],
    conversation: Conversation | None,
) -> Conversation:
    if conversation is None:
        scope_metadata = {"kind": scope.kind, "id": str(scope.identifier)}
        if scope.document_ids is not None:
            scope_metadata["document_ids"] = [str(item) for item in scope.document_ids]
        if scope.task_id is not None:
            scope_metadata["task_id"] = str(scope.task_id)
        conversation = Conversation(
            user_id=user_id,
            document_id=anchor_document_id,
            title=question[:255],
        )
        db.add(conversation)
        db.flush()
        db.add(
            Message(
                conversation_id=conversation.id,
                role="system",
                content=SCOPE_METADATA_PREFIX
                + json.dumps(
                    scope_metadata,
                    separators=(",", ":"),
                ),
            )
        )
    else:
        conversation.updated_at = datetime.now(timezone.utc)

    turn_time = datetime.now(timezone.utc)
    db.add(
        Message(
            conversation_id=conversation.id,
            role="user",
            content=question,
            cited_chunk_ids=[],
            created_at=turn_time,
        )
    )
    db.add(
        Message(
            conversation_id=conversation.id,
            role="assistant",
            content=answer,
            cited_chunk_ids=[source.id for source in citations],
            created_at=turn_time + timedelta(microseconds=1),
        )
    )
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise
    db.refresh(conversation)
    return conversation


def list_owned_conversations(
    db: Session, user_id: UUID, *, limit: int, offset: int
) -> list[dict]:
    conversations = db.scalars(
        select(Conversation)
        .where(Conversation.user_id == user_id)
        .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    results = []
    for conversation in conversations:
        scope = conversation_scope(db, conversation)
        if scope.kind == "subject":
            label = db.scalar(
                select(Subject.name).where(
                    Subject.id == scope.identifier,
                    Subject.user_id == user_id,
                )
            )
        elif scope.task_id is not None:
            label = db.scalar(select(StudyTask.title).where(StudyTask.id == scope.task_id, StudyTask.user_id == user_id))
        else:
            label = db.scalar(
                select(Document.title).where(
                    Document.id == scope.identifier,
                    Document.user_id == user_id,
                )
            )
        results.append(
            {
                "id": conversation.id,
                "title": conversation.title or "Cuộc trò chuyện",
                "scope_type": scope.kind,
                "scope_id": scope.identifier,
                "scope_label": label or "Tài liệu không còn khả dụng",
                "task_id": scope.task_id,
                "updated_at": conversation.updated_at,
            }
        )
    return results


def conversation_messages(
    db: Session, conversation: Conversation, user_id: UUID
) -> list[dict]:
    messages = db.scalars(
        select(Message)
        .where(
            Message.conversation_id == conversation.id,
            Message.role.in_(("user", "assistant")),
        )
        .order_by(Message.created_at, Message.id)
    ).all()
    cited_ids = {
        chunk_id
        for message in messages
        if message.role == "assistant"
        for chunk_id in (message.cited_chunk_ids or [])
    }
    source_by_id = {}
    if cited_ids:
        rows = db.execute(
            select(
                DocumentChunk.id,
                DocumentChunk.document_id,
                Document.title,
                DocumentChunk.page_start,
                DocumentChunk.page_end,
            )
            .join(Document, Document.id == DocumentChunk.document_id)
            .where(
                DocumentChunk.id.in_(cited_ids),
                DocumentChunk.user_id == user_id,
                Document.user_id == user_id,
            )
        ).all()
        source_by_id = {
            row.id: {
                "chunk_id": row.id,
                "document_id": row.document_id,
                "document_title": row.title,
                "page_start": row.page_start,
                "page_end": row.page_end,
            }
            for row in rows
        }
    return [
        {
            "id": message.id,
            "role": message.role,
            "content": message.content,
            "created_at": message.created_at,
            "sources": [
                source_by_id[chunk_id]
                for chunk_id in (message.cited_chunk_ids or [])
                if chunk_id in source_by_id
            ],
        }
        for message in messages
    ]
