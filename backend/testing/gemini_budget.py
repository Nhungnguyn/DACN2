"""TEST-only persistent HTTP budget and synthetic-document gate. No live calls on import."""
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from unittest.mock import patch
from uuid import UUID

from fastapi import Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
import httpx
from pypdf import PdfReader
from pypdf.errors import PyPdfError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.models.study import Document, DocumentChunk
from app.services.ai_provider import AIProviderError
from app.services.storage import document_path
from app.services.text_chunking import clean_page_text, prepare_chunks

PAGES = [
    'STUDYAI SYNTHETIC TEST ONLY. Primary keys uniquely identify each row. '
    'In this fictional course, a backup is scheduled every 37 hours.',
    'STUDYAI SYNTHETIC TEST ONLY. Foreign keys reference rows in another table. '
    'The fictional laboratory has code ORCHID-824. Transaction rollback cancels uncommitted changes.',
]
QUESTION = 'Theo tài liệu, mã phòng thực hành giả lập là gì?'
MODELS = {'embedding': 'gemini-embedding-001', 'chat': 'gemini-3.5-flash-lite'}


class Budget:
    """BEGIN IMMEDIATE serializes reservations across threads/processes. No reset API."""
    def __init__(self, path: Path, profile: str):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as c:
            c.execute('CREATE TABLE IF NOT EXISTS budget (id INTEGER PRIMARY KEY CHECK(id=1), '
                      'profile TEXT NOT NULL, embedding INTEGER NOT NULL, chat INTEGER NOT NULL, '
                      'halted INTEGER NOT NULL, reason TEXT NOT NULL)')
            c.execute('BEGIN IMMEDIATE')
            c.execute("INSERT OR IGNORE INTO budget VALUES (1,?,0,0,0,'')", (profile,))
            if c.execute('SELECT profile FROM budget WHERE id=1').fetchone()[0] != profile:
                raise ValueError('TEST budget target/PDF changed; refusing to reset approval')

    @contextmanager
    def connection(self):
        connection = sqlite3.connect(self.path, timeout=10)
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def status(self):
        with self.connection() as c:
            embedding, chat, halted, reason = c.execute('SELECT embedding,chat,halted,reason FROM budget WHERE id=1').fetchone()
        return {'limits': {'embedding': 2, 'chat': 1}, 'used': {'embedding': embedding, 'chat': chat},
                'remaining': {'embedding': 2-embedding, 'chat': 1-chat},
                'halted': bool(halted), 'reason': reason, 'retry': False}

    def require_remaining(self, *, embedding=0, chat=0):
        state = self.status()
        if state['halted'] or state['remaining']['embedding'] < embedding or state['remaining']['chat'] < chat:
            raise AIProviderError('Ngân sách Gemini TEST đã hết hoặc đã dừng. Không gửi thêm request.', status_code=429)

    def reserve(self, kind):
        if kind not in MODELS:
            raise AIProviderError('Thao tác Gemini TEST không được phép.', status_code=403)
        with self.connection() as c:
            c.execute('BEGIN IMMEDIATE')
            used, halted = c.execute(f'SELECT {kind},halted FROM budget WHERE id=1').fetchone()
            if halted or used >= (2 if kind == 'embedding' else 1):
                raise AIProviderError('Ngân sách Gemini TEST đã hết hoặc đã dừng. Request chưa được gửi.', status_code=429)
            c.execute(f'UPDATE budget SET {kind}={kind}+1 WHERE id=1')

    def halt(self, reason):
        # Only fixed codes are stored; never exception text, keys, headers or provider bodies.
        with self.connection() as c:
            c.execute('UPDATE budget SET halted=1,reason=? WHERE id=1', (reason,))


class BudgetStream(httpx.SyncByteStream):
    def __init__(self, inner, budget):
        self.inner, self.budget = inner, budget

    def __iter__(self):
        try:
            yield from self.inner
        except BaseException:
            self.budget.halt('response_body_failure')
            raise

    def close(self):
        self.inner.close()


class BudgetTransport(httpx.BaseTransport):
    def __init__(self, budget, inner=None):
        self.budget = budget
        self.inner = inner if inner is not None else httpx.HTTPTransport(retries=0)

    def handle_request(self, request):
        url = request.url
        kind = next((kind for kind, model in MODELS.items()
                     if url.path in ((f'/v1beta/models/{model}:embedContent', f'/v1beta/models/{model}:batchEmbedContents')
                                     if kind == 'embedding' else (f'/v1beta/models/{model}:generateContent',))), None)
        if url.scheme != 'https' or url.host != 'generativelanguage.googleapis.com' or url.port not in (None,443) or request.method != 'POST' or kind is None:
            self.budget.halt('unexpected_http_destination_or_model')
            raise AIProviderError('Request ngoài phạm vi Gemini TEST bị chặn trước khi gửi.', status_code=403)
        # Committed before touching the network: failures/timeouts also consume a slot.
        self.reserve(request, kind)
        try:
            response = self.inner.handle_request(request)
        except BaseException:
            self.budget.halt('network_failure')
            raise
        if not 200 <= response.status_code < 300:
            self.record_provider_error(response.status_code)
        response.stream = BudgetStream(response.stream, self.budget)
        return response

    def reserve(self, request, kind):
        self.budget.reserve(kind)

    def record_provider_error(self, status_code):
        self.budget.halt(f'provider_http_{status_code}')

    def close(self):
        self.inner.close()


class RejectAsync(httpx.AsyncBaseTransport):
    async def handle_async_request(self, request):
        raise AIProviderError('Async Gemini không được phép trong bài TEST này.', status_code=403)


def synthetic_pdf(path):
    try:
        raw = Path(path).read_bytes()
        pages = PdfReader(Path(path)).pages
        texts = [clean_page_text(p.extract_text() or '') for p in pages]
    except (OSError, PyPdfError):
        raise ValueError('Approved synthetic PDF is missing or unreadable') from None
    if len(pages) != 2 or texts != PAGES:
        raise ValueError('Only the approved two-page synthetic PDF is allowed')
    return hashlib.sha256(raw).hexdigest()


@contextmanager
def guarded_sdk(budget, *, transport_factory=None):
    """Replace SDK construction only within the TEST runner, never app production code."""
    from app.services import gemini_provider
    from google.genai import types
    original = gemini_provider.genai.Client
    transport_factory = transport_factory or BudgetTransport

    def factory(**kwargs):
        if kwargs.get('vertexai') is not False or not kwargs.get('api_key'):
            raise AIProviderError('Gemini TEST requires explicit Developer API configuration.')
        sync = httpx.Client(transport=transport_factory(budget), trust_env=False, follow_redirects=False)
        asynchronous = httpx.AsyncClient(transport=RejectAsync(), trust_env=False, follow_redirects=False)
        kwargs['http_options'] = types.HttpOptions(timeout=settings.ai_timeout_seconds*1000,
            retry_options=types.HttpRetryOptions(attempts=1), httpx_client=sync, httpx_async_client=asynchronous)
        try:
            return original(**kwargs)
        except BaseException:
            sync.close()
            raise

    with patch.object(gemini_provider.genai, 'Client', factory):
        yield


def install_test_routes(app, engine, budget, approved_hash, approved_pdf_path=None):
    expected = prepare_chunks(PAGES)

    def allowed_document(identifier):
        try:
            identifier = UUID(str(identifier))
            with Session(engine) as db:
                document = db.get(Document, identifier)
                if not document or document.status != 'ready' or document.page_count != 2:
                    return False
                path = document_path(document.storage_path, document.user_id, create_root=False)
                if hashlib.sha256(path.read_bytes()).hexdigest() != approved_hash:
                    return False
                chunks = db.scalars(select(DocumentChunk).where(DocumentChunk.document_id == identifier,
                    DocumentChunk.user_id == document.user_id).order_by(DocumentChunk.chunk_index)).all()
                return len(chunks) == len(expected) and all(
                    all(getattr(chunk, key) == value for key, value in spec.items())
                    for chunk, spec in zip(chunks, expected, strict=True))
        except (ValueError, OSError, HTTPException):
            return False

    @app.middleware('http')
    async def only_approved_rag(request, call_next):
        path = request.url.path.rstrip('/')
        match = re.fullmatch(r'/documents/([a-fA-F0-9-]+)/index', path)
        ai_request = request.method == 'POST' and (bool(match) or path == '/chat/ask')
        if request.method == 'POST':
            # All other AI entrypoints, including summaries/Quiz, are excluded in this mode.
            ordinary = path in {'/auth/register','/auth/login','/auth/refresh','/auth/logout','/subjects'} or bool(
                re.fullmatch(r'/subjects/[a-fA-F0-9-]+/documents|/documents/[a-fA-F0-9-]+/process', path))
            if not ai_request and not ordinary:
                return JSONResponse(status_code=403, content={'detail': 'Chế độ TEST này chỉ cho phép bài RAG giả lập đã duyệt.'})
        if ai_request:
            try:
                if match:
                    identifier = match[1]
                    budget.require_remaining(embedding=1)
                else:
                    data = await request.json()
                    if not isinstance(data, dict) or set(data) != {'question','document_id'} or data['question'].strip() != QUESTION:
                        return JSONResponse(status_code=403, content={'detail': 'Chọn Theo tài liệu và dùng đúng câu hỏi thử nghiệm đã duyệt.'})
                    identifier = data['document_id']
                    budget.require_remaining(embedding=1, chat=1)
                # This is additional restriction; original JWT/ownership dependencies still run.
                import anyio
                if not await anyio.to_thread.run_sync(allowed_document, identifier):
                    return JSONResponse(status_code=403, content={'detail': 'Chỉ PDF giả lập hai trang đã duyệt, có file và chunks hợp lệ trong TEST, được gọi AI.'})
            except (ValueError, AttributeError, TypeError):
                return JSONResponse(status_code=422, content={'detail': 'Yêu cầu RAG TEST không hợp lệ.'})
            except AIProviderError as error:
                return JSONResponse(status_code=error.status_code, content={'detail': str(error)})
            before = budget.status()['used']
            try:
                response = await call_next(request)
            except BaseException:
                if budget.status()['used'] != before:
                    budget.halt('rag_request_failure')
                raise
            if response.status_code >= 400 and budget.status()['used'] != before:
                budget.halt('rag_request_failure')
            return response
        return await call_next(request)

    # CORS must process rejections returned directly by the TEST guard.
    for index, middleware in enumerate(app.user_middleware):
        if middleware.cls is CORSMiddleware:
            app.user_middleware.insert(0, app.user_middleware.pop(index))
            break

    @app.get('/test/gemini-budget', dependencies=[Depends(get_current_user)], tags=['TEST only'])
    def budget_status():
        return budget.status()

    if approved_pdf_path is not None:
        @app.get('/test/synthetic.pdf', tags=['TEST only'])
        def download_synthetic_pdf():
            # Safari can download this public, explicitly synthetic fixture without a JWT.
            # Serve verified bytes, never a user document or an arbitrary path.
            raw = Path(approved_pdf_path).read_bytes()
            if hashlib.sha256(raw).hexdigest() != approved_hash:
                raise HTTPException(409, 'PDF giả lập không còn khớp bài thử đã duyệt.')
            return Response(raw, media_type='application/pdf', headers={
                'Content-Disposition': 'attachment; filename="studyai-synthetic-two-pages.pdf"',
                'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})

    @app.middleware('http')
    async def guard_identity(request, call_next):
        response = await call_next(request)
        response.headers['X-StudyAI-Test-Guard'] = 'gemini-2e-1c'
        response.headers['X-StudyAI-Test-AI'] = 'on' if settings.ai_enabled else 'off'
        return response


def read_status(path):
    """Read counters without initializing/resetting them or connecting PostgreSQL."""
    path = Path(path)
    if not path.exists():
        return {'initialized': False, 'used': {'embedding': 0, 'chat': 0}, 'limits': {'embedding': 2,'chat': 1}}
    connection = sqlite3.connect(path.resolve().as_uri()+'?mode=ro', uri=True)
    try:
        row = connection.execute('SELECT embedding,chat,halted,reason FROM budget WHERE id=1').fetchone()
        return {'initialized': True,'used': {'embedding': row[0],'chat': row[1]},
                'limits': {'embedding': 2,'chat': 1},'halted': bool(row[2]),'reason': row[3]}
    finally:
        connection.close()
