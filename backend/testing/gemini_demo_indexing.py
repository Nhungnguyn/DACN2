"""Run sequential embedding batches for the document approved in Gemini DEMO."""

from threading import Lock, Thread
from uuid import UUID

from fastapi import Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models.study import DocumentChunk, User
from app.services import rag_chat
from app.services.ai_provider import AIProviderError
from testing.gemini_demo_ledger import ACTIVE_OPERATION, DemoMinuteLimit, DemoOperation


class DemoIndexing:
    def __init__(self, engine, scope, ledger):
        self.engine = engine
        self.scope = scope
        self.ledger = ledger
        self.lock = Lock()
        self.worker = None
        self.phase = "idle"
        self.error = None

    def counts(self, db):
        total, embedded = db.execute(select(func.count(DocumentChunk.id), func.count(DocumentChunk.embedding)).where(
            DocumentChunk.document_id == self.scope.document, DocumentChunk.user_id == self.scope.owner)).one()
        return {"chunk_count": total, "embedded_chunk_count": embedded}

    def snapshot(self, db):
        with self.lock:
            counts = self.counts(db)
            phase = self.phase
            if counts["chunk_count"] and counts["embedded_chunk_count"] == counts["chunk_count"]:
                phase = "completed"
            budget = self.ledger.status()
            remaining = budget["remaining"]
            return {**counts, "status": phase, "error": self.error if phase == "stopped" else None,
                    "can_chat": not budget["halted"] and remaining["chat"] > 0
                        and (counts["embedded_chunk_count"] < counts["chunk_count"] or remaining["embedding"] > 0),
                    "can_index": not budget["halted"] and remaining["embedding"] > 0}

    def already_running(self):
        with self.lock:
            return self.worker is not None and self.worker.is_alive()

    def start(self, db, user):
        with self.lock:
            if self.worker is None or not self.worker.is_alive():
                if self.ledger.session_ended.is_set():
                    raise HTTPException(503, "Phiên Gemini DEMO đã kết thúc.")
                self.scope.verify(db, user, self.scope.document)
                self.phase = "running"
                self.error = None
                self.worker = Thread(target=self.run, name="gemini-demo-embedding", daemon=True)
                self.worker.start()

    def set_phase(self, phase, error=None):
        with self.lock:
            self.phase = phase
            self.error = error

    def run(self):
        try:
            while not self.ledger.session_ended.is_set():
                operation = DemoOperation("index", budget=self.ledger)
                token = ACTIVE_OPERATION.set(operation)
                try:
                    with Session(self.engine) as db:
                        user = db.get(User, self.scope.owner)
                        if not user or not user.is_active:
                            raise HTTPException(403, "Tài khoản TEST đã ngừng hoạt động.")
                        self.scope.verify(db, user, self.scope.document)
                        result = rag_chat.index_document(db, user=user, document_id=self.scope.document)
                except HTTPException as error:
                    if not operation.reserved and isinstance(error.__cause__, DemoMinuteLimit):
                        self.set_phase("waiting")
                        self.ledger.session_ended.wait(error.__cause__.wait_seconds)
                        self.set_phase("running")
                        continue
                    if operation.reserved:
                        self.ledger.halt("embedding_job_failure")
                    raise
                except Exception:
                    if operation.reserved:
                        self.ledger.halt("embedding_job_failure")
                    raise
                finally:
                    ACTIVE_OPERATION.reset(token)
                print(f"DEMO index committed: {result['embedded_chunk_count']}/{result['chunk_count']}", flush=True)
                if result["embedded_chunk_count"] == result["chunk_count"]:
                    self.set_phase("completed")
                    return
            self.set_phase("stopped", "Phiên Gemini DEMO đã kết thúc. Các đoạn đã lập chỉ mục đã được lưu.")
        except (HTTPException, AIProviderError) as error:
            self.set_phase("stopped", str(error.detail) if isinstance(error, HTTPException) else str(error))
        except Exception:
            self.set_phase("stopped", "Không thể hoàn tất lập chỉ mục. Các đoạn đã lưu sẽ được giữ khi tiếp tục.")

    def close(self):
        self.ledger.session_ended.set()
        if self.worker:
            self.worker.join()


def install_index_routes(app, get_indexing):
    @app.get("/documents/{document_id}/index-job")
    def status(document_id: UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
        indexing = get_indexing(db, user.id, document_id)
        if not indexing.already_running():
            indexing.scope.verify(db, user, document_id)
        return indexing.snapshot(db)

    @app.post("/documents/{document_id}/index-job", status_code=202)
    def start(document_id: UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
        indexing = get_indexing(db, user.id, document_id)
        indexing.start(db, user)
        return indexing.snapshot(db)
