"""Explicitly approved, bounded live RAG test. TEST database only; never auto-run."""
import argparse
from contextlib import ExitStack
from datetime import datetime, timezone
import io
import json
from pathlib import Path
import secrets
import sys
import threading
import time
from unittest.mock import patch
from uuid import uuid4

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import httpx
from pypdf import PdfReader, PdfWriter
from sqlalchemy import text
import uvicorn

from app.core.config import settings
from testing.database import assert_supported_test_schema, create_test_engine
from testing.pdf_fixture import pdf_bytes
from scripts import run_test_backend


class SmokeFailure(RuntimeError):
    pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute-approved-test', action='store_true')
    parser.add_argument('--confirmed-branch', choices=['studyai-test'])
    args = parser.parse_args()
    if not args.execute_approved_test or args.confirmed_branch != 'studyai-test':
        print('No live test performed. Explicit approval and confirmed studyai-test branch required.')
        return 2

    run_id = uuid4().hex
    root = BACKEND / '.test-artifacts' / f'live-rag-{run_id}'
    root.mkdir(parents=True, exist_ok=False)
    report = {
        'run_id': run_id, 'date_utc': datetime.now(timezone.utc).isoformat(),
        'result': 'NOT TESTED', 'branch_label_confirmed_by_operator': 'studyai-test',
        'preflight': 'NOT TESTED', 'transport': 'HTTP -> FastAPI -> PostgreSQL/pgvector -> Gemini',
        'models': {'chat': 'gemini-3.5-flash-lite', 'embedding': 'gemini-embedding-001', 'dimensions': 768},
        'calls': {'embedding': 0, 'chat': 0}, 'limits': {'embedding': 3, 'chat': 2},
        'provider_http_statuses': [], 'checks': {}, 'answers': [],
        'production_writes': 0, 'retry': False, 'phone': 'NOT TESTED',
    }
    stage = 'preflight'

    def persist():
        (root / 'result.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

    def require(condition, message):
        if not condition:
            raise SmokeFailure(message)

    original_send = httpx.Client.send

    def bounded_send(client, request, *a, **kw):
        host, path = request.url.host, request.url.path
        if host == 'generativelanguage.googleapis.com':
            require(request.url.scheme == 'https' and request.method == 'POST', 'Unexpected Google request')
            if path.endswith((':embedContent', ':batchEmbedContents')):
                kind, model = 'embedding', report['models']['embedding']
            elif path.endswith(':generateContent'):
                kind, model = 'chat', report['models']['chat']
            else:
                raise SmokeFailure('Unexpected Gemini operation; no request sent')
            require(f'/models/{model}:' in path, 'Unexpected Gemini model; no request sent')
            require(report['calls'][kind] < report['limits'][kind], 'Gemini budget exhausted; no request sent')
            # Reserve before sending, including failures/timeouts. Never refund or retry.
            report['calls'][kind] += 1
            persist()
            response = original_send(client, request, *a, **kw)
            report['provider_http_statuses'].append({'kind': kind, 'status': response.status_code})
            persist()
            return response
        require(host == '127.0.0.1' and request.url.port == 18000, 'Unexpected HTTP destination blocked')
        return original_send(client, request, *a, **kw)

    try:
        engine = create_test_engine()
        try:
            with engine.connect() as connection:
                report['test_revision'] = assert_supported_test_schema(connection)
        finally:
            engine.dispose()
        require(bool(settings.gemini_api_key and settings.gemini_api_key.strip()), 'Backend Gemini key is missing')
        report['preflight'] = 'PASS'
        persist()

        pages = [
            'STUDYAI SYNTHETIC TEST ONLY. Primary keys uniquely identify each row. '
            'In this fictional course, a backup is scheduled every 37 hours.',
            'STUDYAI SYNTHETIC TEST ONLY. Foreign keys reference rows in another table. '
            'The fictional laboratory has code ORCHID-824. Transaction rollback cancels uncommitted changes.',
        ]
        writer = PdfWriter()
        for page in pages:
            writer.add_page(PdfReader(io.BytesIO(pdf_bytes(page))).pages[0])
        output = io.BytesIO()
        writer.write(output)
        pdf = output.getvalue()
        report['document_title'] = f'StudyAI Synthetic RAG {run_id[:8]}'
        (root / 'synthetic-two-pages.pdf').write_bytes(pdf)
        require(len(PdfReader(io.BytesIO(pdf)).pages) == 2, 'PDF must contain exactly two pages')

        def run_smoke(app, **_):
            nonlocal stage
            # Fixed port; fail instead of replacing any existing server.
            import socket
            probe = socket.socket()
            try:
                probe.bind(('127.0.0.1', 18000))
            finally:
                probe.close()
            server = uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', port=18000,
                                                 access_log=False, log_level='error'))
            thread = threading.Thread(target=server.run, daemon=True)
            thread.start()
            try:
                deadline = time.monotonic() + 15
                while not server.started and thread.is_alive() and time.monotonic() < deadline:
                    time.sleep(0.05)
                require(server.started, 'TEST HTTP server did not start')
                with httpx.Client(base_url='http://127.0.0.1:18000', timeout=90, follow_redirects=False,
                                  trust_env=False, transport=httpx.HTTPTransport(retries=0)) as client:
                    def request(method, path, expected=200, **kw):
                        response = client.request(method, path, **kw)
                        if response.status_code != expected:
                            # Never print response bodies/auth sessions/provider details on error.
                            report['failed_http'] = {'method': method, 'path': path, 'status': response.status_code}
                            raise SmokeFailure(f'TEST API returned HTTP {response.status_code}')
                        return response.json() if response.content else None

                    stage = 'health'
                    require(request('GET', '/health/db')['connected'], 'TEST database health failed')
                    stage = 'create_test_account'
                    session = request('POST', '/auth/register', 201, json={
                        'email': f'rag-live-{run_id}@example.com', 'display_name': 'Synthetic RAG test',
                        'password': secrets.token_urlsafe(32)})
                    client.headers['Authorization'] = f"Bearer {session['access_token']}"
                    status = request('GET', '/chat/status')
                    require(status['enabled'] and status['configured'], 'TEST AI status not ready')
                    require(status['chat_model'] == report['models']['chat'] and
                            status['embedding_model'] == report['models']['embedding'] and
                            status['embedding_dimensions'] == 768, 'TEST model mismatch')
                    report['checks']['test_ai_status'] = 'PASS'

                    stage = 'create_subject_and_upload'
                    subject = request('POST', '/subjects', 201, json={'name': f'Synthetic RAG {run_id[:8]}'})
                    document = request('POST', f"/subjects/{subject['id']}/documents", 201,
                                       files={'file': (report['document_title'] + '.pdf', pdf, 'application/pdf')})
                    report['document_id'] = document['id']
                    require(document['page_count'] == 2 and document['status'] == 'ready', 'PDF extraction failed')
                    chunks = request('GET', f"/documents/{document['id']}/chunks?limit=100")
                    require(0 < len(chunks) <= settings.ai_embedding_batch_size, 'PDF exceeds approved one-batch setup')
                    require(document['chunk_count'] == len(chunks) and document['embedded_chunk_count'] == 0,
                            'Unexpected initial chunks or pre-existing embeddings')
                    source_by_id = {item['id']: item for item in chunks}
                    report['chunk_count'] = len(chunks)
                    report['checks']['new_two_page_pdf'] = 'PASS'

                    stage = 'index_pdf'
                    indexed = request('POST', f"/documents/{document['id']}/index")
                    report['embedded_chunk_count'] = indexed['embedded_chunk_count']
                    require(indexed['embedded_chunk_count'] == len(chunks), 'Not all chunks indexed; stop without retry')
                    # Independently inspect persisted vectors and execute pgvector distance on TEST rows.
                    audit = create_test_engine()
                    try:
                        with audit.connect() as c, c.begin():
                            c.execute(text('SET TRANSACTION READ ONLY'))
                            rows = c.execute(text('SELECT vector_dims(embedding),vector_norm(embedding),'
                                'embedding <=> embedding FROM document_chunks WHERE document_id=CAST(:id AS uuid)'),
                                {'id': document['id']}).all()
                            require(len(rows) == len(chunks) and all(r[0] == 768 and abs(r[1]-1) < 1e-5 and abs(r[2]) < 1e-5 for r in rows),
                                    'Persisted pgvector dimension/norm/distance failed')
                    finally:
                        audit.dispose()
                    report['checks']['persisted_pgvector_768'] = 'PASS'

                    questions = [
                        'Theo tài liệu, mã phòng thực hành giả lập là gì?',
                        'Theo tài liệu, học phí năm 2027 là bao nhiêu?',
                    ]
                    conversation_ids = []
                    for index, question in enumerate(questions):
                        stage = f'question_{index+1}'
                        result = request('POST', '/chat/ask', json={'document_id': document['id'], 'question': question})
                        conversation_ids.append(result['conversation_id'])
                        record = {'question': question, 'answer': result['answer'], 'citations': result['citations']}
                        report['answers'].append(record)
                        persist()
                        for source in result['citations']:
                            chunk = source_by_id.get(source['chunk_id'])
                            require(chunk is not None and source['document_id'] == document['id'] and
                                    source['page_start'] == chunk['page_start'] and source['page_end'] == chunk['page_end'],
                                    'Citation does not match the uploaded test PDF chunk/pages')
                        if index == 0:
                            require('ORCHID-824' in result['answer'] and any(
                                s['page_start'] == 2 and 'ORCHID-824' in source_by_id[s['chunk_id']]['text']
                                for s in result['citations']), 'Expected answer or page-2 supporting citation missing')
                        else:
                            record['manual_semantic_review_required'] = True
                            require(not result['citations'], 'Unsupported tuition question returned citations; stop for review')
                        stage = f'history_{index+1}'
                        history = request('GET', f"/chat/conversations/{result['conversation_id']}")
                        messages = history['messages']
                        require(len(messages) == 2 and [m['role'] for m in messages] == ['user', 'assistant'] and
                                messages[0]['content'] == question and messages[1]['content'] == result['answer'] and
                                messages[1]['sources'] == result['citations'], 'Stored conversation history mismatch')
                        report['checks'][f'question_{index+1}_and_history'] = 'PASS'
                    listed = request('GET', '/chat/conversations')
                    require(set(conversation_ids).issubset({item['id'] for item in listed}), 'History list missing test conversations')
                    report['checks']['history_list'] = 'PASS'
                    report['result'] = 'PASS; review actual unsupported-answer wording before final report'
            finally:
                server.should_exit = True
                thread.join(15)
                report['test_server_stopped'] = not thread.is_alive()
                require(not thread.is_alive(), 'TEST server did not stop')

        stage = 'start_test_backend'
        with ExitStack() as stack:
            stack.enter_context(patch.multiple(settings, ai_enabled=True, ai_provider='gemini',
                gemini_chat_model='gemini-3.5-flash-lite', gemini_embed_model='gemini-embedding-001',
                gemini_embed_dimension=768, flashcards_enabled=False, study_plans_enabled=False,
                flashcards_ai_enabled=False))
            stack.enter_context(patch.object(httpx.Client, 'send', bounded_send))
            stack.enter_context(patch.object(run_test_backend.uvicorn, 'run', run_smoke))
            stack.enter_context(patch.object(sys, 'argv', ['run_test_backend.py', '--host', '127.0.0.1', '--port', '18000']))
            require(run_test_backend.main() == 0, 'TEST backend/smoke execution failed; inspect recorded stage/status')
        return 0
    except Exception as error:
        report['result'] = 'FAIL'
        report['failure_stage'] = stage
        report['error_type'] = type(error).__name__
        # Only our own fixed messages are safe to include. No provider raw errors/URLs.
        if isinstance(error, SmokeFailure):
            report['error'] = str(error)
        return 2
    finally:
        settings.ai_enabled = False
        report['ai_enabled_after_test'] = settings.ai_enabled
        persist()
        print(json.dumps(report, ensure_ascii=True, indent=2))
        print('Artifact:', str(root / 'result.json'))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    raise SystemExit(main())
