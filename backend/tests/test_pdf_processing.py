from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.services.pdf_processing import prepare_chunks
from app.services.storage import document_path, safe_title


def test_chunks_keep_source_pages_overlap_and_skip_blank_pages():
    chunks = prepare_chunks(["x" * 2500, "   ", "second page"], size=1200, overlap=150)
    assert [c["chunk_index"] for c in chunks] == list(range(len(chunks)))
    assert [c["page_start"] for c in chunks] == [1, 1, 1, 3]
    assert all(c["page_start"] == c["page_end"] and c["text"].strip() for c in chunks)
    assert len(chunks[1]["text"]) == 1200
    assert prepare_chunks(["\n \t"]) == []
    with pytest.raises(ValueError):
        prepare_chunks(["text"], size=10, overlap=10)


def test_storage_refuses_traversal_wrong_owner_and_unmanaged_paths(tmp_path, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "storage_dir", tmp_path)
    owner = uuid4()
    other = uuid4()
    for relative in ["../../private.pdf", "C:/private.pdf", f"{other.hex}/{uuid4().hex}.pdf"]:
        with pytest.raises(HTTPException) as error:
            document_path(relative, owner)
        assert error.value.status_code == 409
    assert document_path(f"{owner.hex}/{uuid4().hex}.pdf", owner).is_relative_to(tmp_path)
    assert safe_title('../../wrong\\lecture.pdf') == 'lecture'
