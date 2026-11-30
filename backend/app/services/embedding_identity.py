"""Local development provenance, separate from the unchanged PostgreSQL schema.

Fail closed when storage is lost or vectors came from an unknown provider.
Back up these manifests together with PostgreSQL; never infer model from length.
"""
import hashlib
import json
import os
import struct
from uuid import UUID, uuid4

from fastapi import HTTPException

from app.core.config import settings
from app.services.storage import storage_root


def profile():
    return {'provider': settings.ai_provider, 'model': settings.embedding_model,
            'dimensions': settings.embedding_dimensions,
            'endpoint': hashlib.sha256(settings.ai_api_base_url.rstrip('/').encode()).hexdigest() if settings.ai_provider == 'openai' else 'native',
            'format': 'retrieval-document-query-v1'}


def fingerprint(chunk):
    digest = hashlib.sha256(chunk.text.encode('utf-8'))
    for value in chunk.embedding:
        # pgvector stores float32. Hash the same bytes before/after DB round trip.
        digest.update(struct.pack('!f', float(value)))
    return digest.hexdigest()


def path_for(owner_id, document_id):
    root = storage_root() / '.embedding-identities' / UUID(str(owner_id)).hex
    path = root / f'{UUID(str(document_id)).hex}.json'
    if path.resolve() != path or not path.is_relative_to(storage_root()):
        raise HTTPException(503, 'Đường dẫn metadata embedding không an toàn.')
    return path


def read(owner_id, document_id):
    path = path_for(owner_id, document_id)
    try:
        if not path.exists():
            return None
        state = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(state, dict) or not isinstance(state.get('chunks'), dict):
            raise ValueError()
        return state
    except (OSError, ValueError):
        raise HTTPException(503, 'Không thể xác minh metadata embedding; chưa gọi AI hoặc ghi đè vector.') from None


def verify(owner_id, document_id, chunks):
    embedded = [chunk for chunk in chunks if chunk.embedding is not None]
    if not embedded:
        return
    state = read(owner_id, document_id)
    if not state or state.get('profile') != profile() or any(
        state['chunks'].get(str(chunk.id)) != fingerprint(chunk) for chunk in embedded):
        raise HTTPException(409, 'Embedding không xác minh được model hoặc không khớp cấu hình. Không trộn/ghi đè; dùng tài liệu mới hoặc yêu cầu duyệt kế hoạch lập chỉ mục lại.')


def record(owner_id, document_id, chunks):
    path = path_for(owner_id, document_id)
    temporary = path.with_suffix(f'.{uuid4().hex}.tmp')
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        state = {'profile': profile(), 'chunks': {str(chunk.id): fingerprint(chunk)
            for chunk in chunks if chunk.embedding is not None}}
        with temporary.open('x', encoding='utf-8') as handle:
            json.dump(state, handle)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    except OSError:
        raise HTTPException(503, 'Chưa lưu được metadata model; thao tác lập chỉ mục chưa hoàn tất.') from None
    finally:
        temporary.unlink(missing_ok=True)
