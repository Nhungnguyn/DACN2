"""Actual PDF page extraction and ownership, isolated SQLite; never Neon/AI."""
import io

from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter

from testing.local_app import local_test_app
from testing.pdf_fixture import pdf_bytes


def test_citation_returns_exact_page_and_preserves_original_and_owner(tmp_path):
    writer = PdfWriter()
    for text in ("Synthetic first page only.", "Synthetic laboratory code ORCHID-824."):
        writer.add_page(PdfReader(io.BytesIO(pdf_bytes(text))).pages[0])
    output = io.BytesIO()
    writer.write(output)
    original = output.getvalue()
    with local_test_app(tmp_path) as app, TestClient(app) as client:
        def register(email):
            result = client.post('/auth/register', json={
                'email': email, 'display_name': 'Citation test',
                'password': 'Citation-test-password-2026!'})
            assert result.status_code == 201, result.text
            return {'Authorization': 'Bearer ' + result.json()['access_token']}
        owner = register('citation-owner@example.com')
        other = register('citation-other@example.com')
        subject = client.post('/subjects', headers=owner, json={'name': 'Synthetic citation'}).json()
        uploaded = client.post(f"/subjects/{subject['id']}/documents", headers=owner,
            files={'file': ('synthetic-two-pages.pdf', original, 'application/pdf')})
        assert uploaded.status_code == 201, uploaded.text
        document = uploaded.json()
        before = client.get(f"/documents/{document['id']}", headers=owner).json()
        url = f"/documents/{document['id']}/file"
        selected = client.get(url + '?page=2', headers=owner)
        assert selected.status_code == 200
        assert selected.headers['X-StudyAI-Source-Page'] == '2'
        pages = PdfReader(io.BytesIO(selected.content)).pages
        assert len(pages) == 1
        assert 'ORCHID-824' in pages[0].extract_text()
        assert 'first page' not in pages[0].extract_text()
        assert client.get(url, headers=owner).content == original
        for page in (0, 3, 101):
            assert client.get(url + f'?page={page}', headers=owner).status_code == 422
        assert client.get(url + '?page=2', headers=other).status_code == 404
        assert client.get(url + '?page=2').status_code == 401
        assert client.get(f"/documents/{document['id']}", headers=owner).json() == before


def test_invalid_pdf_page_does_not_modify_source(tmp_path):
    import pytest
    from fastapi import HTTPException
    from app.services.pdf_processing import pdf_page_bytes
    source = tmp_path / 'broken.pdf'
    source.write_bytes(b'%PDF-1.7\nnot a valid PDF')
    with pytest.raises(HTTPException) as error:
        pdf_page_bytes(source, 1, 100, 1024 * 1024, 20)
    assert error.value.status_code == 422
    assert source.read_bytes() == b'%PDF-1.7\nnot a valid PDF'
