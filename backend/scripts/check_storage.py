"""Read-only reconciliation report. Never deletes files or changes database rows."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.core.database import SessionLocal
from app.models.study import Document
from app.services.storage import document_path, storage_root


def main() -> int:
    if SessionLocal is None:
        print("Database is not configured.")
        return 2
    try:
        root = storage_root(create=False)
        with SessionLocal() as db:
            records = db.scalars(select(Document)).all()
            managed = set()
            missing = legacy = 0
            for record in records:
                try:
                    path = document_path(record.storage_path, record.user_id, create_root=False)
                except Exception:
                    legacy += 1
                    continue
                managed.add(path)
                missing += not path.is_file()
        stored = {path.resolve() for path in root.glob("*/*.pdf") if path.is_file() and path.parent.name != ".incoming"}
        print("Managed document rows:", len(managed))
        print("Missing managed files:", missing)
        print("Unmanaged or legacy paths (untouched):", legacy)
        print("Files without matching metadata:", len(stored - managed))
        incoming = root / ".incoming"
        print("Staging/quarantine files requiring review:", len(list(incoming.iterdir())) if incoming.exists() else 0)
        print("Read-only report. No files or rows changed.")
        return 0
    except Exception as error:
        print("Reconciliation unavailable:", type(error).__name__)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
