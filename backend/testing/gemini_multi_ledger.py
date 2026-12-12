"""Independent, persistent approval and budget for the multi-document TEST mode."""

from pathlib import Path
from threading import Event
import time
from uuid import UUID

from fastapi import HTTPException

from app.services.ai_provider import AIProviderError
from testing.gemini_demo_ledger import BYTES_PER_MINUTE, RPM, DemoLedger, DemoMinuteLimit


TOTAL_LIMITS = {"embedding": 120, "chat": 80}
OWNER_LIMITS = {"embedding": 80, "chat": 50}


class MultiLedger(DemoLedger):
    # Share SQLite connection and duplicate-claim semantics with the single-PDF ledger.
    def __init__(self, path: Path, profile: str, *, initialize=False):
        self.path = path.resolve()
        self.session_ended = Event()
        self.deadline = None
        if initialize:
            self.path.touch(exist_ok=False)
            with self.connection() as db:
                db.executescript("""
                    CREATE TABLE approval (profile TEXT PRIMARY KEY, halted TEXT NOT NULL);
                    CREATE TABLE documents (owner TEXT NOT NULL, document TEXT PRIMARY KEY,
                        pdf_hash TEXT NOT NULL, chunks_hash TEXT NOT NULL, reference TEXT NOT NULL,
                        embedding INTEGER NOT NULL, chat INTEGER NOT NULL, halted TEXT NOT NULL DEFAULT '');
                    CREATE TABLE calls (kind TEXT NOT NULL, sent REAL NOT NULL, size INTEGER NOT NULL,
                        owner TEXT NOT NULL, document TEXT NOT NULL);
                    CREATE TABLE operations (digest TEXT PRIMARY KEY, blocked_until REAL NOT NULL);
                """)
                db.execute("INSERT INTO approval VALUES (?, '')", (profile,))
        with self.connection() as db:
            if db.execute("SELECT profile FROM approval").fetchall() != [(profile,)]:
                raise ValueError("Multi-document ledger profile mismatch")

    def approve(self, scope, reference, embedding, chat):
        if not reference.strip() or not 0 <= embedding <= OWNER_LIMITS["embedding"] or not 1 <= chat <= OWNER_LIMITS["chat"]:
            raise ValueError("Invalid document approval")
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM documents WHERE document=?", (str(scope.document),)).fetchone():
                raise ValueError("Document approval already exists; budget stays unchanged")
            db.execute("INSERT INTO documents VALUES (?, ?, ?, ?, ?, ?, ?, '')", (
                str(scope.owner), str(scope.document), scope.pdf_sha256, scope.chunks_sha256, reference, embedding, chat))

    def document(self, owner, identifier):
        from testing.gemini_demo import DemoScope

        with self.connection() as db:
            row = db.execute("SELECT pdf_hash,chunks_hash FROM documents WHERE owner=? AND document=?",
                             (str(owner), str(identifier))).fetchone()
        if not row:
            raise HTTPException(403, "PDF này chưa được duyệt cho Gemini DEMO. Hãy yêu cầu duyệt tài liệu và ngân sách riêng.")
        return DemoScope(owner, identifier, *row), DocumentBudget(self, owner, identifier)

    def subject_budget(self, owner, document_ids):
        return DocumentBudget(self, owner, *document_ids)

    def approved_documents(self, owner):
        with self.connection() as db:
            return {UUID(identifier) for identifier, in db.execute(
                "SELECT document FROM documents WHERE owner=?", (str(owner),))}

    def owner_status(self, owner):
        with self.connection() as db:
            ids = db.execute("SELECT document FROM documents WHERE owner=?", (str(owner),)).fetchall()
        return {"documents": {identifier: DocumentBudget(self, owner, UUID(identifier)).status() for identifier, in ids}}

    def status(self):
        with self.connection() as db:
            used = dict(db.execute("SELECT kind,count(*) FROM calls GROUP BY kind"))
            reason = db.execute("SELECT halted FROM approval").fetchone()[0]
        return {"remaining": {kind: cap - used.get(kind, 0) for kind, cap in TOTAL_LIMITS.items()},
                "halted": bool(reason), "reason": reason, "retry": False}

    def reserve(self, kind, size):
        raise AIProviderError("Yêu cầu Gemini thiếu ngân sách của PDF đã duyệt.", status_code=403)


class DocumentBudget:
    def __init__(self, ledger, owner, *documents):
        self.ledger = ledger
        self.owner = str(owner)
        self.documents = tuple(sorted({str(document) for document in documents}))
        if not self.documents:
            raise ValueError("Missing document budget")
        self.session_ended = ledger.session_ended

    def remaining(self, db):
        global_halt = db.execute("SELECT halted FROM approval").fetchone()[0]
        usage = {kind: (total, owner) for kind, total, owner in db.execute("""
            SELECT kind, count(*), count(CASE WHEN owner=? THEN 1 END)
            FROM calls GROUP BY kind
        """, (self.owner,))}
        limits = dict(OWNER_LIMITS)
        remaining = {}
        for kind in limits:
            total_used, owner_used = usage.get(kind, (0, 0))
            remaining[kind] = min(TOTAL_LIMITS[kind] - total_used, OWNER_LIMITS[kind] - owner_used)
        reason = global_halt
        for document in self.documents:
            row = db.execute("SELECT embedding,chat,halted FROM documents WHERE owner=? AND document=?",
                             (self.owner, document)).fetchone()
            if not row:
                raise AIProviderError("PDF chưa được duyệt cho Gemini DEMO.", status_code=403)
            # A request using several PDFs counts once globally, once for the owner,
            # and once for every included PDF. Older rows already store a single UUID.
            doc_usage = dict(db.execute("""
                SELECT kind,count(*) FROM calls WHERE instr('|' || document || '|', ?) > 0 GROUP BY kind
            """, (f"|{document}|",)))
            for kind, cap in zip(("embedding", "chat"), row[:2]):
                limits[kind] = min(limits[kind], cap)
                remaining[kind] = min(remaining[kind], cap - doc_usage.get(kind, 0))
            reason = reason or row[2]
        return {"limits": limits, "remaining": remaining, "halted": bool(reason),
                "reason": reason, "retry": False}

    def status(self):
        with self.ledger.connection() as db:
            return self.remaining(db)

    def claim(self, fingerprint):
        self.ledger.claim(fingerprint)

    def release(self, fingerprint):
        self.ledger.release(fingerprint)

    def reserve(self, kind, size):
        with self.ledger.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            deadline = self.ledger.deadline
            if self.session_ended.is_set() or (deadline is not None and time.monotonic() >= deadline):
                raise AIProviderError("Phiên Gemini DEMO đã hết hạn.", status_code=503)
            status = self.remaining(db)
            if status["halted"]:
                raise AIProviderError("Gemini DEMO đã dừng sau lỗi nhà cung cấp hoặc quota.", status_code=429)
            if status["remaining"][kind] <= 0:
                raise AIProviderError("Đã hết ngân sách Gemini DEMO ở cấp phiên, tài khoản hoặc PDF.", status_code=429)
            now = time.time()
            recent, recent_size, oldest = db.execute("""
                SELECT count(*), coalesce(sum(size),0), min(sent) FROM calls WHERE kind=? AND sent>?
            """, (kind, now - 60)).fetchone()
            if recent >= RPM[kind] or recent_size + size > BYTES_PER_MINUTE[kind]:
                raise DemoMinuteLimit(oldest + 60 - now if oldest is not None else 60)
            db.execute("INSERT INTO calls VALUES (?, ?, ?, ?, ?)", (kind, now, size, self.owner, "|".join(self.documents)))

    def halt(self, reason):
        with self.ledger.connection() as db:
            db.executemany("UPDATE documents SET halted=? WHERE document=? AND halted=''",
                           [(reason, document) for document in self.documents])
