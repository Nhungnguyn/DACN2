"""No network: prove the TEST guard at actual SDK/HTTP boundaries and route scope."""
from concurrent.futures import ThreadPoolExecutor
import io
from pathlib import Path

from fastapi.testclient import TestClient
import httpx
from pypdf import PdfReader, PdfWriter
import pytest

from app.core.config import settings
from app.services.ai_provider import AIProviderError
from testing import gemini_budget as guard
from testing.local_app import local_test_app
from testing.pdf_fixture import pdf_bytes


def request(kind='embedding', model=None, host='generativelanguage.googleapis.com'):
    model = model or guard.MODELS[kind]
    operation = 'batchEmbedContents' if kind == 'embedding' else 'generateContent'
    return httpx.Request('POST', f'https://{host}/v1beta/models/{model}:{operation}')


def synthetic_file(tmp_path):
    writer = PdfWriter()
    for text in guard.PAGES:
        writer.add_page(PdfReader(io.BytesIO(pdf_bytes(text))).pages[0])
    path = tmp_path / 'synthetic.pdf'
    with path.open('wb') as output:
        writer.write(output)
    return path


def test_http_limits_are_reserved_before_send_and_persist_across_restart(tmp_path):
    path = tmp_path / 'budget.sqlite'
    budget = guard.Budget(path, 'test-profile')
    sent = []
    transport = guard.BudgetTransport(budget, httpx.MockTransport(lambda req: (sent.append(req.url.path), httpx.Response(200))[1]))
    transport.handle_request(request())
    transport.handle_request(request())
    transport.handle_request(request('chat'))
    for kind in ('embedding','chat'):
        with pytest.raises(AIProviderError) as error:
            transport.handle_request(request(kind))
        assert error.value.status_code == 429
    assert len(sent) == 3
    restored = guard.Budget(path, 'test-profile')
    assert restored.status()['used'] == {'embedding': 2, 'chat': 1}
    with pytest.raises(AIProviderError):
        restored.reserve('embedding')
    with pytest.raises(ValueError):
        guard.Budget(path, 'different-test-target')


def test_parallel_clicks_and_process_instances_share_one_atomic_budget(tmp_path):
    path = tmp_path / 'budget.sqlite'
    budgets = [guard.Budget(path, 'same-approval') for _ in range(4)]
    sent = []
    def run(index):
        transport = guard.BudgetTransport(budgets[index % 4], httpx.MockTransport(lambda req: (sent.append(1), httpx.Response(200))[1]))
        try:
            transport.handle_request(request())
            return True
        except AIProviderError:
            return False
    with ThreadPoolExecutor(max_workers=8) as pool:
        result = list(pool.map(run, range(20)))
    assert sum(result) == len(sent) == 2
    assert budgets[0].status()['used']['embedding'] == 2


@pytest.mark.parametrize(('failure','provider_status'), [
    ('http429',429),('http503',503),('timeout',None),('body',None),
])
def test_provider_failure_consumes_slot_and_latches_stop_without_retry(tmp_path, failure, provider_status):
    budget = guard.Budget(tmp_path / 'budget.sqlite', 'profile')
    sent = []
    class BrokenBody(httpx.SyncByteStream):
        def __iter__(self):
            raise httpx.ReadTimeout('mock timeout')
            yield b''
    def respond(req):
        sent.append(1)
        if failure == 'timeout':
            raise httpx.ConnectTimeout('mock timeout')
        if failure == 'body':
            return httpx.Response(200, stream=BrokenBody())
        return httpx.Response(provider_status)
    with httpx.Client(transport=guard.BudgetTransport(budget, httpx.MockTransport(respond))) as client:
        if provider_status is not None:
            assert client.send(request()).status_code == provider_status
        else:
            with pytest.raises(httpx.TimeoutException):
                client.send(request())
        with pytest.raises(AIProviderError):
            client.send(request('chat'))
    assert sent == [1]
    assert budget.status()['used'] == {'embedding': 1, 'chat': 0}
    assert budget.status()['halted']
    if provider_status is not None:
        assert budget.status()['reason'] == f'provider_http_{provider_status}'


@pytest.mark.parametrize('kwargs', [{'host':'example.com'}, {'model':'unapproved-model'}])
def test_wrong_destination_or_model_is_blocked_before_network(tmp_path, kwargs):
    budget = guard.Budget(tmp_path / 'budget.sqlite', 'profile')
    transport = guard.BudgetTransport(budget, httpx.MockTransport(lambda _: pytest.fail('No network allowed')))
    with pytest.raises(AIProviderError):
        transport.handle_request(request(**kwargs))
    assert budget.status()['used'] == {'embedding':0,'chat':0}
    assert budget.status()['halted']


def test_real_google_sdk_uses_guarded_transport_single_attempt_and_no_retry(tmp_path, monkeypatch):
    from app.services import gemini_provider
    budget = guard.Budget(tmp_path / 'budget.sqlite', 'profile')
    monkeypatch.setattr(settings, 'ai_enabled', True)
    monkeypatch.setattr(settings, 'gemini_api_key', 'mock-key-never-transmitted')
    monkeypatch.setattr(settings, 'gemini_embed_dimension', 768)
    monkeypatch.setattr(settings, 'gemini_embed_model', guard.MODELS['embedding'])
    sent = []
    def provider(req):
        sent.append(1)
        return httpx.Response(429, json={'error': {'code':429,'message':'mock quota','status':'RESOURCE_EXHAUSTED'}})
    original = guard.BudgetTransport
    monkeypatch.setattr(guard, 'BudgetTransport', lambda b: original(b, httpx.MockTransport(provider)))
    with guard.guarded_sdk(budget):
        with pytest.raises(AIProviderError):
            gemini_provider.embeddings(['synthetic text'], task_type='RETRIEVAL_DOCUMENT')
    assert len(sent) == 1
    assert budget.status()['halted']
    assert budget.status()['used']['embedding'] == 1


def test_synthetic_pdf_gate_and_test_routes_keep_jwt_and_reject_other_ai(tmp_path):
    fixture = synthetic_file(tmp_path)
    fingerprint = guard.synthetic_pdf(fixture)
    with pytest.raises(ValueError):
        guard.synthetic_pdf(Path(__file__))
    with local_test_app(tmp_path / 'app') as app:
        web_origin = settings.cors_origins[0]
        budget = guard.Budget(tmp_path / 'budget.sqlite', 'profile')
        from app.core import database
        # Install before the app receives its first request.
        guard.install_test_routes(app, database.engine, budget, fingerprint, fixture)
        client = TestClient(app)
        assert client.get('/health').headers['X-StudyAI-Test-Guard'] == 'gemini-2e-1c'
        download = client.get('/test/synthetic.pdf')
        assert download.status_code == 200 and download.content == fixture.read_bytes()
        assert client.get('/test/gemini-budget').status_code == 401
        session = client.post('/auth/register', json={'email':'budget@example.com','display_name':'Budget test','password':'Only-a-local-fixture-2026!'}).json()
        client.headers['Authorization'] = f"Bearer {session['access_token']}"
        subject = client.post('/subjects', json={'name':'Synthetic budget'}).json()
        raw = fixture.read_bytes()
        doc = client.post(f"/subjects/{subject['id']}/documents", files={'file':('synthetic.pdf',raw,'application/pdf')}).json()
        assert client.get('/test/gemini-budget').json()['used'] == {'embedding':0,'chat':0}
        assert client.post(f"/documents/{doc['id']}/index").status_code == 200
        assert client.post('/chat/ask', json={'document_id':doc['id'],'question':guard.QUESTION}).status_code == 200
        assert client.post('/chat/ask', json={'subject_id':subject['id'],'question':guard.QUESTION}).status_code == 403
        rejected = client.post('/chat/ask', json={'document_id':doc['id'],'question':'Other question'},
                               headers={'Origin': web_origin})
        assert rejected.status_code == 403
        assert rejected.headers['Access-Control-Allow-Origin'] == web_origin
        assert rejected.headers['Access-Control-Allow-Credentials'] == 'true'
        assert client.post(f"/documents/{doc['id']}/quiz-suggestions",json={'count':5}).status_code == 403
        other = client.post(f"/subjects/{subject['id']}/documents",files={'file':('other.pdf',pdf_bytes('Unapproved text'),'application/pdf')}).json()
        assert client.post(f"/documents/{other['id']}/index").status_code == 403
        assert budget.status()['used'] == {'embedding':0,'chat':0}  # local_app AI is explicitly mocked
        client.close()


def test_runner_refuses_unbounded_ai_before_any_database_connection(monkeypatch):
    from scripts import run_test_backend as runner
    monkeypatch.setattr(settings, 'ai_enabled', True)
    monkeypatch.setattr(runner, 'create_test_engine', lambda: pytest.fail('No DB before safety check'))
    monkeypatch.setattr('sys.argv', ['run_test_backend.py'])
    assert runner.main() == 2
    monkeypatch.setattr(settings, 'ai_enabled', False)
    monkeypatch.setattr('sys.argv', ['run_test_backend.py','--enable-gemini'])
    assert runner.main() == 2


def test_local_gemini_serves_normal_routes_without_the_fixture_guard(tmp_path, monkeypatch):
    from sqlalchemy import create_engine
    from app.core import database
    from scripts import run_test_backend as runner

    monkeypatch.setattr(settings, 'ai_enabled', False)
    monkeypatch.setattr(settings, 'ai_provider', 'mock')
    monkeypatch.setattr(settings, 'gemini_api_key', 'unused-fixture-key')
    monkeypatch.setattr(settings, 'storage_dir', settings.storage_dir)
    monkeypatch.setattr(settings, 'jwt_secret_key', settings.jwt_secret_key)
    monkeypatch.setattr(database, 'engine', database.engine)
    monkeypatch.setattr(runner, 'BACKEND', tmp_path)
    monkeypatch.setattr(runner, 'TEST_ROOT', tmp_path / 'manual')
    monkeypatch.setattr(runner, 'create_test_engine', lambda: create_engine('sqlite://'))
    monkeypatch.setattr(runner, 'assert_supported_test_schema', lambda *_, **__: None)

    def check_server(app, **kwargs):
        assert kwargs['host'] == '127.0.0.1'
        assert settings.ai_configured
        assert settings.ai_enabled and settings.ai_provider == 'gemini'
        with TestClient(app) as client:
            assert client.get('/test/synthetic.pdf').status_code == 404
            assert client.post('/chat/ask', json={}).status_code == 401

    monkeypatch.setattr(runner.uvicorn, 'run', check_server)
    monkeypatch.setattr('sys.argv', ['run_test_backend.py', '--local-gemini'])
    assert runner.main() == 0
    assert not settings.ai_enabled and settings.ai_provider == 'mock'


def test_read_only_status_does_not_initialize_a_budget(tmp_path):
    path = tmp_path / 'not-started.sqlite'
    assert guard.read_status(path)['initialized'] is False
    assert not path.exists()
    budget = guard.Budget(path, 'profile')
    budget.reserve('embedding')
    assert guard.read_status(path)['used'] == {'embedding':1,'chat':0}


def test_guarded_runner_preparation_does_not_enable_ai_or_send_requests(tmp_path, monkeypatch):
    from sqlalchemy import create_engine
    from app.core import database
    from scripts import run_test_backend as runner
    monkeypatch.setattr(settings, 'ai_enabled', False)
    monkeypatch.setattr(settings, 'storage_dir', settings.storage_dir)
    monkeypatch.setattr(settings, 'jwt_secret_key', settings.jwt_secret_key)
    monkeypatch.setattr(database, 'engine', database.engine)
    monkeypatch.setattr(runner, 'BACKEND', tmp_path)
    monkeypatch.setattr(runner, 'TEST_ROOT', tmp_path / 'manual')
    monkeypatch.setattr(runner, 'BUDGET_FILE', tmp_path / 'budget.sqlite')
    monkeypatch.setattr(runner, 'APPROVED_PDF', synthetic_file(tmp_path))
    monkeypatch.setattr(runner, 'create_test_engine', lambda: create_engine('sqlite://'))
    monkeypatch.setattr(runner, 'assert_supported_test_schema', lambda *_,**__: '20261127_0001')
    monkeypatch.setattr(runner, 'test_database_url', lambda: 'postgresql://test.invalid/test')
    started = []
    def server(app, **kwargs):
        started.append(True)
        assert settings.ai_enabled is False
        assert kwargs['workers'] == 1
        assert '/test/gemini-budget' in {getattr(route, 'path', None) for route in app.routes}
    monkeypatch.setattr(runner.uvicorn, 'run', server)
    monkeypatch.setattr('sys.argv', ['run_test_backend.py','--gemini-budget-2e-1c'])
    assert runner.main() == 0 and started == [True]
    assert settings.ai_enabled is False
    assert guard.read_status(runner.BUDGET_FILE)['used'] == {'embedding':0,'chat':0}


def test_live_device_server_has_a_hard_deadline_and_disables_ai(monkeypatch):
    from scripts import run_test_backend as runner
    monkeypatch.setattr(settings, 'ai_enabled', True)  # isolated fake server, no SDK/network
    calls = []
    class FakeTimer:
        def __init__(self, seconds, callback):
            assert seconds == 60
            self.callback = callback
        def start(self):
            self.callback()
        def cancel(self):
            calls.append('cancelled')
    class FakeServer:
        should_exit = False
        def __init__(self, config): pass
        def run(self):
            assert self.should_exit and settings.ai_enabled is False
            calls.append('stopped')
    monkeypatch.setattr(runner.threading, 'Timer', FakeTimer)
    monkeypatch.setattr(runner.uvicorn, 'Server', FakeServer)
    runner.run_device_server(object(), '127.0.0.1', 18000, 60)
    assert calls == ['stopped','cancelled'] and settings.ai_enabled is False
