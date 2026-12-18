"""Validate one approved Neon TEST account and PDF before enabling paid operations."""

from dataclasses import dataclass
import hashlib
import json
import math
from pathlib import Path
import re
import tempfile
from threading import Lock
from uuid import UUID

from anyio import to_thread
from fastapi import Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import bearer_scheme, get_current_user, get_db
from app.core.config import settings
from app.models.study import Document, DocumentChunk, User
from app.schemas.chat import ChatAskRequest
from app.schemas.document_learning import QuizGenerate, SummaryAdvance
from app.services import conversation_history, document_summary, embedding_identity, rag_chat
from app.services.ai_provider import AIProviderError
from app.services.library import owned_document, owned_subject
from app.services.pdf_processing import extract_pdf
from app.services.storage import document_path
from app.services.text_chunking import prepare_chunks
from app.services.vector_retrieval import RetrievalScope
from testing.gemini_demo_ledger import ACTIVE_OPERATION, DemoOperation, PROVIDER_OPERATIONS
from testing.gemini_demo_indexing import DemoIndexing, install_index_routes


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


def document_snapshot(db, owner, identifier):
    document = owned_document(db, identifier, owner)
    if document.status != "ready" or not document.page_count:
        raise HTTPException(409, "PDF DEMO chưa được xử lý thành công.")
    path = document_path(document.storage_path, owner, create_root=False)
    try:
        if not path.is_file() or not 0 < path.stat().st_size <= settings.pdf_max_bytes:
            raise OSError()
        raw = path.read_bytes()
    except OSError:
        raise HTTPException(409, "Thiếu file gốc, không đọc được file hoặc PDF DEMO vượt giới hạn.") from None
    chunks = list(db.scalars(select(DocumentChunk).where(DocumentChunk.document_id == identifier,
        DocumentChunk.user_id == owner).order_by(DocumentChunk.chunk_index)))
    if not chunks:
        raise HTTPException(409, "PDF DEMO chưa có chunks văn bản.")
    if any(chunk.embedding is not None and (len(chunk.embedding) != settings.embedding_dimensions
           or not any(chunk.embedding) or not all(math.isfinite(value) for value in chunk.embedding)) for chunk in chunks):
        raise HTTPException(409, "Embedding của PDF không hợp lệ hoặc khác model đang dùng. Hãy dùng bản PDF mới.")
    rows = [{key: getattr(chunk, key) for key in ("chunk_index", "page_start", "page_end", "text")} for chunk in chunks]
    return document, raw, chunks, rows


@dataclass(frozen=True)
class DemoScope:
    owner: UUID
    document: UUID
    pdf_sha256: str
    chunks_sha256: str

    @classmethod
    def inspect(cls, db, owner, identifier, scratch: Path):
        user = db.get(User, owner)
        if not user or not user.is_active:
            raise HTTPException(404, "Tài khoản TEST đã chọn không hoạt động.")
        document, raw, chunks, rows = document_snapshot(db, owner, identifier)
        with tempfile.TemporaryDirectory(prefix="gemini-demo-inspect-", dir=scratch) as directory:
            source = Path(directory) / "review.pdf"
            source.write_bytes(raw)
            extracted = extract_pdf(source, settings.pdf_max_pages, settings.pdf_processing_timeout_seconds)
        if extracted["page_count"] != document.page_count or prepare_chunks(extracted["pages"]) != rows:
            raise HTTPException(409, "Chunks DEMO không khớp nội dung trích lại từ PDF gốc.")
        embedding_identity.verify(owner, identifier, chunks)
        scope = cls(owner, identifier, hashlib.sha256(raw).hexdigest(), digest(rows))
        try:
            summary_calls = document_summary.maximum_calls(len(document_summary.split_batches(chunks)))
        except HTTPException as error:
            if error.status_code != 413:
                raise
            summary_calls = None
        return scope, {"title": document.title, "page_count": document.page_count, "chunks": len(chunks),
                       "full_summary_maximum_calls": summary_calls,
                       "embedded": sum(chunk.embedding is not None for chunk in chunks)}

    def verify(self, db, user, document_id):
        if user.id != self.owner or document_id != self.document:
            raise HTTPException(403, "Gemini DEMO chỉ dùng tài khoản và PDF đã duyệt.")
        document, raw, chunks, rows = document_snapshot(db, self.owner, self.document)
        if hashlib.sha256(raw).hexdigest() != self.pdf_sha256 or digest(rows) != self.chunks_sha256:
            raise HTTPException(409, "File hoặc chunks DEMO đã thay đổi. Cần duyệt lại trước khi gửi AI.")
        embedding_identity.verify(user.id, document.id, chunks)
        return chunks


AI_PATH = re.compile(r"/documents/([\w-]+)/(index|quiz-suggestions|summaries)|/summaries/([\w-]+)/advance")
OPERATIONS = {"index": "index", "quiz-suggestions": "suggest", "summaries": "prepare"}


@dataclass(frozen=True)
class DemoPermission:
    owner: UUID
    document_ids: tuple[UUID, ...]
    budget: object
    checkpoint: list[str] | None = None
    subject: RetrievalScope | None = None
    lexical: bool = False


def install_demo_routes(app, engine, scope, ledger, *, defense_smoke=False, quiz_pilot=False):
    if quiz_pilot and (scope is None or ledger.operation_limits is None):
        raise ValueError("Quiz pilot requires one approved document and an operation-scoped ledger.")
    if defense_smoke:
        def defense_status(user):
            if user.id != scope.owner:
                return "Tài khoản này chưa được duyệt gọi Gemini trong phiên bảo vệ."
            if ledger.status()["halted"]:
                return "Phiên Gemini đã dừng sau lỗi nhà cung cấp. Có thể mở lại kết quả đã lưu."
            return None

        app.state.defense_gemini_status = defense_status
    jobs = {}
    job_lock = Lock()
    app.state.automatic_indexing = True
    app.state.subject_chat = scope is None

    def get_indexing(db, owner, identifier):
        if scope is None:
            document = owned_document(db, identifier, owner)
            if document.status != "ready":
                raise HTTPException(409, "PDF chưa được xử lý thành công.")
            if not document_path(document.storage_path, owner, create_root=False).is_file():
                raise HTTPException(409, "Thiếu file PDF gốc trên Backend TEST. Hãy tải bản gốc vào một môn TEST mới.")
            active_scope, budget = ledger.document(owner, identifier)
        else:
            if (owner, identifier) != (scope.owner, scope.document):
                raise HTTPException(403, "Gemini DEMO chỉ dùng tài khoản và PDF đã duyệt.")
            active_scope, budget = scope, ledger
        with job_lock:
            job = jobs.get(identifier)
            if job is None:
                if ledger.session_ended.is_set():
                    raise HTTPException(503, "Phiên Gemini DEMO đã kết thúc.")
                job = DemoIndexing(engine, active_scope, budget)
                jobs[identifier] = job
            return job

    install_index_routes(app, get_indexing)

    @app.exception_handler(AIProviderError)
    async def budget_error(request, error):
        return JSONResponse(status_code=error.status_code, content={"detail": str(error)})

    def subject_sources(db, user, selected):
        owned_subject(db, selected.identifier, user.id)
        approvals = ledger.approved_documents(user.id)
        documents = list(db.scalars(select(Document).where(Document.subject_id == selected.identifier,
            Document.user_id == user.id).order_by(Document.title, Document.id)))
        # A saved conversation keeps its original document set. New conversations use current approvals.
        document_ids = selected.document_ids
        if document_ids is None:
            document_ids = tuple(document.id for document in documents if document.id in approvals)
        rows = []
        ready = set()
        all_indexed = True
        for document in documents:
            row = {"id": str(document.id), "title": document.title, "included": document.id in document_ids,
                   "status": "excluded", "error": "PDF chưa được duyệt." if document.id not in approvals else "PDF ngoài phạm vi hội thoại này."}
            if row["included"]:
                try:
                    indexing = get_indexing(db, user.id, document.id)
                    indexing.scope.verify(db, user, document.id)
                    snapshot = indexing.snapshot(db)
                    row.update(snapshot)
                    if snapshot["chunk_count"] > 0:
                        ready.add(document.id)
                    if snapshot["embedded_chunk_count"] < snapshot["chunk_count"]:
                        all_indexed = False
                except HTTPException as error:
                    row.update(status="blocked", error=str(error.detail))
            rows.append(row)
        available = bool(document_ids) and ready == set(document_ids)
        budget = ledger.subject_budget(user.id, document_ids) if available else None
        can_ask = False
        if budget:
            status = budget.status()
            required = {"chat"} if not all_indexed else PROVIDER_OPERATIONS["ask"]
            can_ask = not status["halted"] and all(status["remaining"][kind] > 0 for kind in required)
        if not document_ids:
            message = "Môn chưa có PDF được duyệt cho Gemini."
        elif not available:
            message = "Hãy xử lý PDF có thể trích xuất văn bản và kiểm tra phạm vi môn học."
        elif not can_ask:
            message = "Ngân sách Gemini của môn hoặc PDF đã hết, hoặc phiên đang dừng."
        elif not all_indexed:
            message = "PDF đã có văn bản; có thể chat bằng các đoạn văn bản liên quan. Chuẩn bị embedding là tùy chọn."
        else:
            message = "Có thể hỏi trên các PDF đã duyệt của môn học."
        return {"subject_id": str(selected.identifier), "documents": rows, "can_ask": can_ask,
                "vector_ready": all_indexed,
                "message": message}, document_ids, budget

    if scope is None:
        @app.get("/subjects/{subject_id}/chat-sources")
        def get_subject_sources(subject_id: UUID, conversation_id: UUID | None = None,
                                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
            selected = RetrievalScope("subject", subject_id)
            if conversation_id:
                conversation = conversation_history.get_owned_conversation(db, conversation_id, user.id)
                selected = conversation_history.conversation_scope(db, conversation)
                if (selected.kind, selected.identifier) != ("subject", subject_id):
                    raise HTTPException(404, "Không tìm thấy hội thoại của môn học.")
            return subject_sources(db, user, selected)[0]

    def validate(credentials, operation, identifier, payload):
        with Session(engine) as db:
            user = get_current_user(credentials, db)
            if scope is not None and user.id != scope.owner:
                raise HTTPException(403, "Tài khoản chưa được phép sử dụng Gemini DEMO.")
            if quiz_pilot and operation != "suggest":
                raise HTTPException(403, "Phiên DEMO này chỉ cho phép tạo một đề xuất Quiz.")
            if quiz_pilot and (payload.count, payload.page_start, payload.page_end) != (5, 18, 19):
                raise HTTPException(403, "Quiz pilot chỉ cho phép 5 câu lấy từ trang PDF 18–19.")
            if operation == "ask":
                selected = None
                if payload.conversation_id:
                    conversation = conversation_history.get_owned_conversation(db, payload.conversation_id, user.id)
                    selected = conversation_history.conversation_scope(db, conversation)
                    identifier = selected.identifier
                elif payload.subject_id:
                    selected = RetrievalScope("subject", payload.subject_id)
                else:
                    identifier = payload.document_id
                if selected is not None and selected.kind == "subject":
                    if scope is not None:
                        raise HTTPException(403, "Phiên này chỉ cho phép một PDF. Hãy chọn Theo tài liệu.")
                    status, ids, budget = subject_sources(db, user, selected)
                    if not status["can_ask"]:
                        raise HTTPException(429 if budget else 409, status["message"])
                    subject = RetrievalScope("subject", selected.identifier, ids)
                    return DemoPermission(user.id, ids, budget, subject=subject,
                                          lexical=not status["vector_ready"])
            if operation == "advance":
                _, state = document_summary.load(db, user.id, identifier)
                identifier = UUID(state["document_id"])
                if defense_smoke and ((state["page_start"], state["page_end"]) != (17, 19) or state["maximum_calls"] != 1):
                    raise HTTPException(403, "Phiên bảo vệ chỉ duyệt tóm tắt một lượt cho trang PDF 17–19.")
            if defense_smoke and operation == "suggest" and (payload.count, payload.page_start, payload.page_end) != (5, 17, 19):
                raise HTTPException(403, "Phiên bảo vệ chỉ duyệt một bộ 5 câu từ trang PDF 17–19.")
            if defense_smoke and operation == "index":
                raise HTTPException(403, "Phiên bảo vệ dùng các embedding đã lưu.")
            indexing = get_indexing(db, user.id, identifier)
            chunks = indexing.scope.verify(db, user, identifier)
            checkpoint = None
            if operation == "advance":
                within_range = [chunk for chunk in chunks if chunk.page_start >= state["page_start"] and chunk.page_end <= state["page_end"]]
                if state["batches"] != document_summary.split_batches(within_range):
                    raise HTTPException(409, "Bản tóm tắt DEMO chưa khớp chunks đã duyệt. Hãy tạo bản mới.")
            if operation == "index":
                if indexing.already_running():
                    raise HTTPException(409, "PDF đang được lập chỉ mục tự động. Hãy xem tiến độ hiện tại.")
                checkpoint = [str(chunk.id) for chunk in chunks if chunk.embedding is None][:settings.ai_embedding_batch_size]
            lexical = operation == "ask" and any(chunk.embedding is None for chunk in chunks)
            return DemoPermission(user.id, (identifier,), indexing.ledger, checkpoint, lexical=lexical)

    @app.middleware("http")
    async def demo_scope(request, call_next):
        route = request.url.path
        match = AI_PATH.fullmatch(route)
        if request.method != "POST" or (route != "/chat/ask" and not match):
            return await call_next(request)
        try:
            credentials = await bearer_scheme(request)
            if credentials is None:
                raise HTTPException(401, "Vui lòng đăng nhập.", headers={"WWW-Authenticate": "Bearer"})
            payload = None
            identifier = None
            if route == "/chat/ask":
                operation = "ask"
                payload = ChatAskRequest.model_validate(await read_payload(request))
            elif match[3]:
                operation = "advance"
                identifier = UUID(match[3])
                payload = SummaryAdvance.model_validate(await read_payload(request))
            else:
                operation = OPERATIONS[match[2]]
                identifier = UUID(match[1])
                if operation == "suggest":
                    payload = QuizGenerate.model_validate(await read_payload(request))
            permission = await to_thread.run_sync(validate, credentials, operation, identifier, payload)
            if operation == "prepare":
                return await call_next(request)
            budget = permission.budget
            remaining = await to_thread.run_sync(budget.status)
            provider_operation = "ask_lexical" if operation == "ask" and permission.lexical else operation
            if defense_smoke and any(remaining.get("operation_remaining", {}).get(operation, {}).get(kind, 0) <= 0
                                     for kind in PROVIDER_OPERATIONS[operation]):
                raise HTTPException(429, "Thao tác đã hết lượt trong phiên bảo vệ.")
            if remaining["halted"] or any(remaining["remaining"][kind] <= 0 for kind in PROVIDER_OPERATIONS[provider_operation]):
                raise HTTPException(429, "Gemini DEMO đã hết ngân sách hoặc đã dừng. Kiểm tra trạng thái, không bấm gửi lại.")
            parts = [route, payload.model_dump(mode="json") if payload else None, permission.checkpoint]
            ids = [str(identifier) for identifier in permission.document_ids]
            stable_scope = ids[0] if permission.subject is None else sorted(ids)
            fingerprint = digest(parts if scope is not None else [str(permission.owner), stable_scope, *parts])
            await to_thread.run_sync(budget.claim, fingerprint)
            active = DemoOperation(provider_operation, budget=budget)
            permit = ACTIVE_OPERATION.set(active)
            history = rag_chat.INCLUDE_CONVERSATION_HISTORY.set(False)
            subject_token = rag_chat.APPROVED_SUBJECT_SCOPE.set(permission.subject)
            try:
                return await call_next(request)
            finally:
                rag_chat.APPROVED_SUBJECT_SCOPE.reset(subject_token)
                rag_chat.INCLUDE_CONVERSATION_HISTORY.reset(history)
                ACTIVE_OPERATION.reset(permit)
                if not active.reserved:
                    await to_thread.run_sync(budget.release, fingerprint)
        except ValidationError:
            return JSONResponse(status_code=422, content={"detail": "Nội dung yêu cầu Gemini DEMO không hợp lệ."})
        except (ValueError, OSError, KeyError, TypeError):
            return JSONResponse(status_code=409, content={"detail": "Không xác minh được phạm vi PDF GEMINI DEMO."})
        except HTTPException as error:
            return JSONResponse(status_code=error.status_code, content={"detail": error.detail}, headers=error.headers)
        except AIProviderError as error:
            return JSONResponse(status_code=error.status_code, content={"detail": str(error)})

    @app.get("/test/gemini-demo/status")
    def demo_status(user: User = Depends(get_current_user)):
        if scope is not None and user.id != scope.owner:
            raise HTTPException(403, "Tài khoản chưa được phép sử dụng Gemini DEMO.")
        try:
            return ledger.status() if scope is not None else ledger.owner_status(user.id)
        except AIProviderError as error:
            raise HTTPException(error.status_code, str(error)) from None

    # Gateway rejections can occur before FastAPI's usual CORS middleware.
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins,
                       allow_credentials=True, allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
                       allow_headers=["Authorization", "Content-Type"])
    def close():
        ledger.session_ended.set()
        with job_lock:
            active_jobs = list(jobs.values())
        for job in active_jobs:
            job.close()

    return close


async def read_payload(request):
    if int(request.headers.get("content-length", "0")) > 20000:
        raise HTTPException(413, "Yêu cầu Gemini DEMO vượt kích thước cho phép.")
    raw = await request.body()
    if len(raw) > 20000:
        raise HTTPException(413, "Yêu cầu Gemini DEMO vượt kích thước cho phép.")
    return json.loads(raw)
