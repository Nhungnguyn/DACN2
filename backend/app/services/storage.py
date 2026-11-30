import re
from pathlib import Path
from uuid import UUID

from fastapi import HTTPException

from app.core.config import settings


def storage_root(*, create: bool = True) -> Path:
    # Relative configuration is anchored to backend, never to an arbitrary cwd.
    from app.core.config import BACKEND_DIR
    root = settings.storage_dir
    if not root.is_absolute():
        root = BACKEND_DIR / root
    root = root.resolve()
    if create:
        root.mkdir(parents=True, exist_ok=True)
    return root


def document_path(relative: str, owner_id: UUID, *, create_root: bool = True) -> Path:
    if not re.fullmatch(r"[0-9a-f]{32}/[0-9a-f]{32}\.pdf", relative) or relative.split("/")[0] != owner_id.hex:
        raise HTTPException(409, "Đường dẫn tài liệu cũ cần được kiểm tra trước khi thao tác.")
    root = storage_root(create=create_root)
    lexical = root / relative
    target = lexical.resolve()
    if not target.is_relative_to(root) or target != lexical:
        raise HTTPException(409, "Đường dẫn lưu trữ không hợp lệ.")
    return target


def safe_title(filename: str | None) -> str:
    name = (filename or "Tài liệu.pdf").replace("\\", "/").split("/")[-1]
    name = "".join(c for c in name if c.isprintable()).strip()
    if name.lower().endswith(".pdf"):
        name = name[:-4]
    return name.strip()[:255] or "Tài liệu PDF"
