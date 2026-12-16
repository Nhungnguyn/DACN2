"""Restore a verified backup to a new, separate database on the confirmed TEST endpoint."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
from secrets import token_urlsafe
import sys
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.stdout.reconfigure(encoding="utf-8")

from app.api.dependencies import get_db
from app.core import database
from app.core.config import settings
from app.core.security import create_access_token
from app.main import create_app
from backup_test_study_data import (baseline_fingerprints, checksum, direct_test_url, postgres_environment,
                                    run_tool, target_fingerprint)
from testing.database import assert_supported_test_schema, database_identity, schema_tables, test_database_url


def verify_access(engine, storage: Path, files: list[dict]) -> None:
    by_path = {entry["path"]: entry for entry in files}
    with engine.connect() as connection:
        documents = connection.execute(text("SELECT id, user_id, storage_path FROM public.documents")).all()

    def session():
        with Session(engine) as db:
            yield db

    with patch.multiple(settings, ai_enabled=False, storage_dir=storage, jwt_secret_key=token_urlsafe(48)), \
            patch.object(database, "engine", engine):
        app = create_app()
        app.dependency_overrides[get_db] = session
        with TestClient(app) as client:
            assert client.get("/health").status_code == 200, "Restore health check failed."
            verified = 0
            for document, owner, relative in documents:
                if relative not in by_path:
                    continue
                token = create_access_token(owner)
                headers = {"Authorization": f"Bearer {token}"}
                assert client.get("/auth/me", headers=headers).status_code == 200, "Restored owner is inaccessible."
                source = client.get(f"/documents/{document}/file", headers=headers)
                assert source.status_code == 200, "Protected PDF could not be opened from recovery storage."
                assert sha256(source.content).hexdigest() == by_path[relative]["sha256"], "Restored PDF bytes differ."
                verified += 1
            assert verified == len(files) and verified > 0, "Expected restored PDF checks did not run."

            credentials = {"email": f"restore-{uuid4().hex}@example.com", "password": token_urlsafe(24)}
            register = client.post("/auth/register", json={**credentials, "display_name": "Kiểm tra khôi phục TEST"})
            assert register.status_code == 201, "Registration against the restored database failed."
            login = client.post("/auth/login", json=credentials)
            assert login.status_code == 200, "Password login against the restored database failed."
            header = {"Authorization": f"Bearer {login.json()['access_token']}"}
            document = next(doc for doc, _, path in documents if path in by_path)
            assert client.get(f"/documents/{document}/file", headers=header).status_code == 404, "PDF owner check failed."


def restore(manifest_path: Path, pg_bin: Path) -> None:
    raw = test_database_url()
    if database_identity(raw)[:2] == database_identity(settings.database_url)[:2]:
        raise RuntimeError("Recovery requires a TEST endpoint separate from the application endpoint.")
    manifest_path = manifest_path.resolve(strict=True)
    backup_root = (BACKEND / ".test-artifacts" / "test-backups").resolve()
    if not manifest_path.is_relative_to(backup_root) or manifest_path.name != "manifest.json":
        raise RuntimeError("Select the verified TEST manifest under .test-artifacts/test-backups.")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    archive = manifest_path.with_name("database.dump")
    revision = manifest.get("revision")
    tables = tuple(manifest.get("baseline_tables") or manifest.get("baseline_fingerprints", {}).keys())
    if (manifest["target_fingerprint"] != target_fingerprint(raw) or set(tables) != set(schema_tables(revision))
            or len(tables) != len(schema_tables(revision))
            or manifest["dump_sha256"] != checksum(archive) or not manifest.get("baseline_fingerprints")):
        raise RuntimeError("Backup identity, archive checksum or baseline does not match TEST.")

    direct = direct_test_url(raw)
    name = f"studyai_restore_{uuid4().hex[:16]}"
    destination = direct.set(database=name)
    restore_tool = pg_bin / ("pg_restore.exe" if os.name == "nt" else "pg_restore")
    if not restore_tool.is_file():
        raise RuntimeError("pg_restore is required in --pg-bin.")
    admin = create_engine(direct, isolation_level="AUTOCOMMIT", hide_parameters=True)
    try:
        with admin.connect() as connection:
            if assert_supported_test_schema(connection) != revision:
                raise RuntimeError("Source TEST is no longer at the approved starting revision.")
            # The destination name is generated locally from a UUID; no SQL input is accepted.
            connection.exec_driver_sql(f"CREATE DATABASE {name} TEMPLATE template0")
    finally:
        admin.dispose()
    print(f"Created separate recovery database on TEST: {name}", flush=True)

    run_tool(restore_tool, ["--no-password", "--single-transaction", "--exit-on-error", "--no-owner",
                            "--no-privileges", "--dbname", name, str(archive)], postgres_environment(destination))
    recovered = create_engine(destination, hide_parameters=True)
    try:
        with recovered.connect() as connection:
            connection.execute(text("SET TRANSACTION READ ONLY"))
            assert connection.scalar(text("SELECT current_database()")) == name, "Unexpected recovery database."
            assert assert_supported_test_schema(connection) == revision, "Wrong recovery revision."
            assert set(inspect(connection).get_table_names(schema="public")) == set(tables) | {"alembic_version"}, \
                "Restored table names differ."
            assert baseline_fingerprints(connection, tables) == manifest["baseline_fingerprints"], \
                "Restored table contents differ."
            assert connection.scalar(text("SELECT '[1,2]'::vector <-> '[1,2]'::vector")) == 0, "pgvector check failed."
            assert connection.scalar(text("SELECT 'StudyAI'::citext = 'studyai'::citext")), "citext check failed."
        verify_access(recovered, manifest_path.parent / "storage", manifest["pdfs"])
    finally:
        recovered.dispose()
    proof = {"database": name, "revision": revision, "dump_sha256": manifest["dump_sha256"],
             "target_fingerprint": manifest["target_fingerprint"], "restored_tables": len(manifest["baseline_fingerprints"]),
             "protected_pdfs_verified": len(manifest["pdfs"]), "password_login_verified": True}
    manifest_path.with_name("restore-proof.json").write_text(json.dumps(proof, indent=2) + "\n", encoding="utf-8")
    print(f"Recovery PASS. All {len(tables)} table contents, both extensions, protected PDFs, password login and owner isolation verified.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backup-manifest", type=Path, required=True)
    parser.add_argument("--pg-bin", type=Path, required=True)
    args = parser.parse_args()
    try:
        restore(args.backup_manifest, args.pg_bin.resolve())
    except (AssertionError, RuntimeError) as error:
        print(f"Recovery stopped: {error}")
        return 2
    except Exception as error:
        print(f"Recovery stopped: {type(error).__name__}.")
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
