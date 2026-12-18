"""Persistent provider-request limits for the separately approved Gemini demo."""

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
import json
from pathlib import Path
import sqlite3
from threading import Event
import time

from app.services.ai_provider import AIProviderError
from testing.gemini_budget import BudgetTransport


# The wire-size limits are local estimates, not Google's token counts.
LIMITS = {"chat": 30, "embedding": 40}
RPM = {"chat": 10, "embedding": 15}
BYTES_PER_CALL = {"chat": 65536, "embedding": 16384}
BYTES_PER_MINUTE = {"chat": 196608, "embedding": 24576}
OUTPUT_TOKENS = 8192
ACTIVE_OPERATION = ContextVar("gemini_demo_operation", default=None)
PROVIDER_OPERATIONS = {"ask": {"chat", "embedding"}, "ask_lexical": {"chat"},
                       "index": {"embedding"}, "advance": {"chat"}, "suggest": {"chat"}}


@dataclass
class DemoOperation:
    name: str
    reserved: bool = False
    budget: object = None


class DemoMinuteLimit(AIProviderError):
    def __init__(self, wait_seconds):
        super().__init__("Đã chạm giới hạn theo phút của Gemini DEMO. Chờ ít nhất một phút.", status_code=429)
        self.wait_seconds = max(0.1, wait_seconds)


class DemoLedger:
    def __init__(self, path: Path, profile: str, *, initialize: bool = False, limits=None, operation_limits=None):
        self.path = path.resolve()
        self.limits = dict(LIMITS if limits is None else limits)
        self.operation_limits = operation_limits
        self.session_ended = Event()
        self.deadline = None
        if initialize:
            self.path.touch(exist_ok=False)
            with self.connection() as db:
                db.executescript("""
                    CREATE TABLE approval (profile TEXT PRIMARY KEY, halted TEXT NOT NULL);
                    CREATE TABLE calls (kind TEXT NOT NULL, sent REAL NOT NULL, size INTEGER NOT NULL);
                    CREATE TABLE operations (digest TEXT PRIMARY KEY, blocked_until REAL NOT NULL);
                """)
                db.execute("INSERT INTO approval VALUES (?, '')", (profile,))
                if self.operation_limits is not None:
                    db.execute("CREATE TABLE operation_calls (operation TEXT NOT NULL, kind TEXT NOT NULL)")
        with self.connection() as db:
            if db.execute("SELECT profile FROM approval").fetchall() != [(profile,)]:
                raise ValueError("Demo ledger does not match the approved scope")

    @contextmanager
    def connection(self):
        # mode=rw prevents a missing or moved ledger from being silently replaced.
        try:
            db = sqlite3.connect(self.path.as_uri() + "?mode=rw", uri=True, timeout=5)
        except sqlite3.Error:
            raise AIProviderError("Không mở được ledger Gemini DEMO. Đã chặn yêu cầu AI.") from None
        try:
            with db:
                yield db
        except sqlite3.Error:
            raise AIProviderError("Không đọc/ghi được ngân sách Gemini DEMO. Đã chặn yêu cầu AI.") from None
        finally:
            db.close()

    def status(self):
        with self.connection() as db:
            totals = dict(db.execute("SELECT kind, count(*) FROM calls GROUP BY kind"))
            reason = db.execute("SELECT halted FROM approval").fetchone()[0]
            if self.operation_limits is not None:
                used_operations = {(op, kind): count for op, kind, count in db.execute(
                    "SELECT operation, kind, count(*) FROM operation_calls GROUP BY operation, kind")}
            else:
                used_operations = None
        result = {"limits": self.limits, "remaining": {kind: cap - totals.get(kind, 0) for kind, cap in self.limits.items()},
                "halted": bool(reason), "reason": reason, "retry": False}
        if used_operations is not None:
            result["operation_remaining"] = {op: {kind: cap - used_operations.get((op, kind), 0)
                                                    for kind, cap in kinds.items()}
                                             for op, kinds in self.operation_limits.items()}
        return result

    def claim(self, fingerprint):
        now = time.time()
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            entry = db.execute("SELECT blocked_until FROM operations WHERE digest=?", (fingerprint,)).fetchone()
            if entry and entry[0] > now:
                raise AIProviderError("Yêu cầu AI giống nhau đang xử lý hoặc vừa gửi. Hãy xem kết quả trước khi thử lại.", status_code=409)
            db.execute("DELETE FROM operations WHERE blocked_until<=?", (now,))
            db.execute("INSERT INTO operations VALUES (?, ?)", (fingerprint, now + 180))

    def release(self, fingerprint):
        with self.connection() as db:
            db.execute("DELETE FROM operations WHERE digest=?", (fingerprint,))

    def reserve(self, kind, size):
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            if self.session_ended.is_set() or (self.deadline is not None and time.monotonic() >= self.deadline):
                raise AIProviderError("Phiên Gemini DEMO đã hết hạn. Tiến độ đã lưu vẫn được giữ.", status_code=503)
            now = time.time()
            if db.execute("SELECT halted FROM approval").fetchone()[0]:
                raise AIProviderError("Gemini DEMO đã dừng sau lỗi nhà cung cấp hoặc quota. Kiểm tra trạng thái, không tự gửi lại.", status_code=429)
            total, recent, recent_size, oldest = db.execute("""
                SELECT count(*), count(CASE WHEN sent>? THEN 1 END),
                       coalesce(sum(CASE WHEN sent>? THEN size END),0),
                       min(CASE WHEN sent>? THEN sent END)
                FROM calls WHERE kind=?
            """, (now - 60, now - 60, now - 60, kind)).fetchone()
            if total >= self.limits[kind]:
                raise AIProviderError("Đã hết ngân sách Gemini DEMO cho loại yêu cầu này.", status_code=429)
            if recent >= RPM[kind] or recent_size + size > BYTES_PER_MINUTE[kind]:
                raise DemoMinuteLimit((oldest + 60 - now) if oldest is not None else 60)
            if self.operation_limits is not None:
                active = ACTIVE_OPERATION.get()
                name = active.name if active else ""
                cap = self.operation_limits.get(name, {}).get(kind, 0)
                used = db.execute("SELECT count(*) FROM operation_calls WHERE operation=? AND kind=?", (name, kind)).fetchone()[0]
                if used >= cap:
                    raise AIProviderError("Đã hết ngân sách Gemini cho thao tác này.", status_code=429)
                db.execute("INSERT INTO operation_calls VALUES (?, ?)", (name, kind))
            db.execute("INSERT INTO calls VALUES (?, ?, ?)", (kind, now, size))

    def halt(self, reason):
        with self.connection() as db:
            db.execute("UPDATE approval SET halted=? WHERE halted=''", (reason,))


class DemoTransport(BudgetTransport):
    def record_provider_error(self, status_code):
        if getattr(self.budget, "operation_limits", None) is not None:
            self.budget.halt(f"provider_http_{status_code}")
        else:
            super().record_provider_error(status_code)

    def reserve(self, request, kind):
        operation = ACTIVE_OPERATION.get()
        if operation is None or kind not in PROVIDER_OPERATIONS[operation.name]:
            raise AIProviderError("Yêu cầu ngoài phạm vi Gemini DEMO bị chặn.", status_code=403)
        if len(request.content) > BYTES_PER_CALL[kind]:
            raise AIProviderError("Nội dung vượt giới hạn Gemini DEMO. Hãy giảm phạm vi hoặc độ dài câu hỏi.", status_code=413)
        if kind == "chat":
            config = json.loads(request.content).get("generationConfig", {})
            tokens = config.get("maxOutputTokens")
            if type(tokens) is not int or not 1 <= tokens <= OUTPUT_TOKENS:
                raise AIProviderError("Thiếu giới hạn token đầu ra Gemini DEMO.", status_code=403)
        (operation.budget or self.budget).reserve(kind, len(request.content))
        operation.reserved = True
