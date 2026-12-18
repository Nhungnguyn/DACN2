from dataclasses import dataclass
import math
import re
import unicodedata
from uuid import UUID

from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from fastapi import HTTPException
from app.models.study import Document, DocumentChunk


@dataclass(frozen=True)
class RetrievalScope:
    kind: str
    identifier: UUID
    document_ids: tuple[UUID, ...] | None = None
    page_ranges: tuple[tuple[int, int], ...] | None = None
    task_id: UUID | None = None
    chunk_ids: tuple[UUID, ...] | None = None


def _apply_scope(statement, scope):
    if scope.chunk_ids is not None:
        statement = statement.where(DocumentChunk.id.in_(scope.chunk_ids))
    if scope.page_ranges is None:
        return statement
    return statement.where(or_(*(
        and_(DocumentChunk.page_start >= start, DocumentChunk.page_end <= end)
        for start, end in scope.page_ranges
    )))


@dataclass(frozen=True)
class RetrievedChunk:
    id: UUID
    document_id: UUID
    title: str
    page_start: int
    page_end: int
    text: str
    distance: float


def scoped_documents_statement(user_id: UUID, scope: RetrievalScope):
    statement = select(Document.id).where(
        Document.user_id == user_id,
        Document.status == "ready",
    )
    if scope.kind == "document":
        statement = statement.where(Document.id == scope.identifier)
    elif scope.kind == "subject":
        statement = statement.where(Document.subject_id == scope.identifier)
    else:
        raise ValueError("Unsupported RAG scope.")
    if scope.document_ids is not None:
        statement = statement.where(Document.id.in_(scope.document_ids))
    return statement


def chunk_embedding_counts(
    db: Session, user_id: UUID, scope: RetrievalScope
) -> tuple[int, int]:
    statement = (
        select(
            func.count(DocumentChunk.id),
            func.count(DocumentChunk.embedding),
        )
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(
            DocumentChunk.user_id == user_id,
            Document.user_id == user_id,
            Document.id.in_(scoped_documents_statement(user_id, scope)),
        )
    )
    statement = _apply_scope(statement, scope)
    total, embedded = db.execute(statement).one()
    return int(total), int(embedded)


def retrieval_statement(
    *,
    user_id: UUID,
    scope: RetrievalScope,
    query_embedding: list[float],
) -> Select:
    if len(query_embedding) != settings.embedding_dimensions:
        raise ValueError("Query embedding dimension does not match configuration.")
    if not all(math.isfinite(value) for value in query_embedding) or not any(query_embedding):
        raise ValueError("Query embedding must be finite and nonzero.")

    distance = DocumentChunk.embedding.cosine_distance(query_embedding)
    statement = (
        select(
            DocumentChunk.id,
            DocumentChunk.document_id,
            Document.title,
            DocumentChunk.page_start,
            DocumentChunk.page_end,
            DocumentChunk.text,
            distance.label("distance"),
        )
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(
            DocumentChunk.user_id == user_id,
            Document.user_id == user_id,
            Document.status == "ready",
            DocumentChunk.embedding.is_not(None),
            distance <= settings.rag_max_cosine_distance,
            Document.id.in_(scoped_documents_statement(user_id, scope)),
        )
    )
    statement = _apply_scope(statement, scope)
    if scope.kind == "subject" and scope.document_ids is not None:
        ranked = statement.add_columns(func.row_number().over(partition_by=DocumentChunk.document_id,
            order_by=(distance, DocumentChunk.chunk_index)).label("pdf_rank")).subquery()
        return select(ranked).order_by(ranked.c.pdf_rank, ranked.c.distance, ranked.c.id).limit(settings.rag_top_k)
    return statement.order_by(distance).limit(settings.rag_top_k)


def assert_scope_embedding_dimensions(db: Session, user_id: UUID, scope: RetrievalScope) -> None:
    invalid = db.scalar(
        _apply_scope(select(func.count(DocumentChunk.id)).where(
            DocumentChunk.user_id == user_id,
            DocumentChunk.document_id.in_(scoped_documents_statement(user_id, scope)),
            DocumentChunk.embedding.is_not(None),
            (func.vector_dims(DocumentChunk.embedding) != settings.embedding_dimensions)
            | (func.vector_norm(DocumentChunk.embedding) == 0),
        ), scope)
    )
    if invalid:
        raise HTTPException(409, "Embedding hiện có không khớp cấu hình hoặc có vector không hợp lệ. Chưa thay đổi dữ liệu; cần kiểm tra mô hình đã dùng.")
    from app.services import embedding_identity
    rows = db.scalars(_apply_scope(select(DocumentChunk).where(
        DocumentChunk.user_id == user_id,
        DocumentChunk.document_id.in_(scoped_documents_statement(user_id, scope)),
        DocumentChunk.embedding.is_not(None)), scope)).all()
    documents = {}
    for chunk in rows:
        documents.setdefault(chunk.document_id, []).append(chunk)
    for document_id, chunks in documents.items():
        embedding_identity.verify(user_id, document_id, chunks)


def retrieve_relevant_chunks(
    db: Session,
    *,
    user_id: UUID,
    scope: RetrievalScope,
    query_embedding: list[float],
) -> list[RetrievedChunk]:
    rows = db.execute(
        retrieval_statement(
            user_id=user_id,
            scope=scope,
            query_embedding=query_embedding,
        )
    ).all()
    result: list[RetrievedChunk] = []
    remaining = settings.rag_context_max_chars
    for row in rows:
        if row.distance is None or not math.isfinite(float(row.distance)) or float(row.distance) > settings.rag_max_cosine_distance:
            continue
        if remaining <= 0:
            break
        text = row.text[:remaining]
        if not text.strip():
            continue
        result.append(
            RetrievedChunk(
                id=row.id,
                document_id=row.document_id,
                title=row.title,
                page_start=row.page_start,
                page_end=row.page_end,
                text=text,
                distance=float(row.distance),
            )
        )
        remaining -= len(text)
    return result


_LEXICAL_STOP_WORDS = {
    "ban", "cac", "can", "cho", "co", "cua", "duoc", "giai", "gi", "hay",
    "hoc", "hop", "khong", "la", "lieu", "minh", "mon", "mot", "nao", "nay",
    "nhung", "noi", "pdf", "tai", "te", "the", "thich", "tong", "tren",
    "trong", "tu", "va", "ve", "voi", "y",
}


def _without_diacritics(value: str) -> str:
    return "".join(
        character for character in unicodedata.normalize("NFD", value)
        if not unicodedata.combining(character)
    )


def retrieve_relevant_chunks_lexically(
    db: Session,
    *,
    user_id: UUID,
    scope: RetrievalScope,
    question: str,
) -> list[RetrievedChunk]:
    tokens = []
    for token in dict.fromkeys(re.findall(r"[^\W_]+", question.casefold())):
        if len(token) > 1 and _without_diacritics(token) not in _LEXICAL_STOP_WORDS:
            tokens.append(token)
        if len(tokens) == 16:
            break
    if not tokens:
        return []

    predicates = [DocumentChunk.text.ilike(f"%{token}%") for token in tokens]
    statement = (
        select(
            DocumentChunk.id,
            DocumentChunk.document_id,
            Document.title,
            DocumentChunk.page_start,
            DocumentChunk.page_end,
            DocumentChunk.text,
            DocumentChunk.chunk_index,
        )
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(
            DocumentChunk.user_id == user_id,
            Document.user_id == user_id,
            Document.status == "ready",
            Document.id.in_(scoped_documents_statement(user_id, scope)),
            or_(*predicates),
        )
    )
    rows = db.execute(_apply_scope(statement, scope)).all()
    if not rows:
        return []

    document_frequency = {
        token: sum(token in row.text.casefold() for row in rows)
        for token in tokens
    }
    phrase = " ".join(tokens)
    ranked = []
    for row in rows:
        text = row.text.casefold()
        score = sum(
            (1 + math.log((len(rows) + 1) / (document_frequency[token] + 1)))
            * min(text.count(token), 3)
            for token in tokens
            if token in text
        )
        if len(phrase) >= 5 and phrase in text:
            score += 2
        if score > 0:
            ranked.append((score, row))
    ranked.sort(key=lambda item: (-item[0], item[1].document_id, item[1].chunk_index))

    selected = []
    remaining = settings.rag_context_max_chars
    for _, row in ranked:
        if len(selected) >= settings.rag_top_k or remaining <= 0:
            break
        text = row.text[:remaining]
        if not text.strip():
            continue
        selected.append(RetrievedChunk(
            id=row.id,
            document_id=row.document_id,
            title=row.title,
            page_start=row.page_start,
            page_end=row.page_end,
            text=text,
            distance=0.0,
        ))
        remaining -= len(text)
    return selected
