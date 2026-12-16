"""Create a local verified logical backup of confirmed TEST and its PDF files."""
import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.stdout.reconfigure(encoding="utf-8")

from app.core.config import settings
from app.core.database import normalized_database_url
from app.services.storage import document_path
from testing.database import (
    TestDatabaseSafetyError, assert_supported_test_schema, database_identity, schema_tables, test_database_url,
)


def checksum(path: Path) -> str:
    digest = sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def target_fingerprint(raw_url: str) -> str:
    return sha256(json.dumps(database_identity(raw_url)).encode("utf-8")).hexdigest()


def baseline_fingerprints(connection, tables: tuple[str, ...] | None = None) -> dict[str, str]:
    connection.execute(text("SET LOCAL TIME ZONE 'UTC'"))
    if tables is None:
        revision = connection.scalar(text("SELECT version_num FROM alembic_version"))
        tables = schema_tables(revision)
    inspector = inspect(connection)
    quote = connection.dialect.identifier_preparer.quote
    fingerprints = {}
    for table in tables:
        primary_key = inspector.get_pk_constraint(table, schema="public").get("constrained_columns") or []
        if not primary_key:
            raise RuntimeError(f"Cannot fingerprint {table}: a primary key is required.")
        ordering = ", ".join(f"entry.{quote(column)}" for column in primary_key)
        rows = connection.execute(
            text(f"SELECT to_jsonb(entry)::text FROM public.{quote(table)} AS entry ORDER BY {ordering}")
        )
        digest = sha256()
        for (value,) in rows:
            digest.update(value.encode("utf-8"))
            digest.update(b"\n")
        fingerprints[table] = digest.hexdigest()
    return fingerprints


def run_tool(executable: Path, arguments: list[str], environment: dict[str, str]) -> None:
    result = subprocess.run([str(executable), *arguments], env=environment, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, timeout=180, check=False)
    if result.returncode:
        raise RuntimeError(f"{executable.name} failed with exit code {result.returncode}.")


def copy_owned_pdfs(connection, root: Path) -> tuple[list[dict], int]:
    rows = connection.execute(text("SELECT user_id, storage_path, size_bytes FROM public.documents ORDER BY id"))
    originals = []
    unavailable = 0
    storage = BACKEND / ".test-artifacts" / "manual-backend" / "storage"
    with patch.object(settings, "storage_dir", storage):
        for owner, relative, size in rows:
            try:
                source = document_path(relative, owner, create_root=False)
                if not source.is_file() or source.stat().st_size != size:
                    unavailable += 1
                    continue
            except (HTTPException, FileNotFoundError):
                unavailable += 1
                continue
            dest = root / "storage" / relative
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, dest)
            digest = checksum(dest)
            if dest.stat().st_size != size or digest != checksum(source):
                raise RuntimeError("A PDF changed during the backup.")
            originals.append({"path": relative, "size_bytes": size, "sha256": digest})
    return originals, unavailable


def direct_test_url(raw: str):
    pooled = make_url(normalized_database_url(raw))
    direct = pooled.set(host=pooled.host.replace("-pooler.", "."))
    if database_identity(direct.render_as_string(hide_password=False)) != database_identity(raw):
        raise TestDatabaseSafetyError("Direct endpoint must identify the same confirmed TEST database.")
    if set(direct.query) - {"sslmode", "channel_binding"}:
        raise TestDatabaseSafetyError("Unexpected TEST connection options; review them before using PostgreSQL tools.")
    return direct


def postgres_environment(direct) -> dict[str, str]:
    clean_env = {key: value for key, value in os.environ.items() if not key.upper().startswith("PG")}
    pg_env = {**clean_env, "PGHOST": direct.host, "PGPORT": str(direct.port or 5432),
              "PGDATABASE": direct.database, "PGUSER": direct.username,
              "PGSSLMODE": direct.query.get("sslmode", "require"), "PGCONNECT_TIMEOUT": "10"}
    if direct.password is not None:
        pg_env["PGPASSWORD"] = direct.password
    if "channel_binding" in direct.query:
        pg_env["PGCHANNELBINDING"] = direct.query["channel_binding"]
    return pg_env


def backup(bin_dir: Path) -> None:
    suffix = ".exe" if os.name == "nt" else ""
    dump_tool, restore_tool = (bin_dir / (name + suffix) for name in ("pg_dump", "pg_restore"))
    if not dump_tool.is_file() or not restore_tool.is_file():
        raise RuntimeError("pg_dump and pg_restore are required in --pg-bin.")
    raw = test_database_url()
    direct = direct_test_url(raw)
    pg_env = postgres_environment(direct)
    pg_env["PGOPTIONS"] = "-c default_transaction_read_only=on"
    clean_env = {key: value for key, value in os.environ.items() if not key.upper().startswith("PG")}

    now = datetime.now(timezone.utc)
    root = BACKEND / ".test-artifacts" / "test-backups" / f"{now:%Y%m%dT%H%M%SZ}-{uuid4().hex[:8]}"
    archive = root / "database.dump"
    engine = create_engine(direct, hide_parameters=True, connect_args={"connect_timeout": 10})
    try:
        with engine.connect() as connection:
            connection.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
            revision = assert_supported_test_schema(connection)
            tables = schema_tables(revision)
            root.mkdir(parents=True, exist_ok=False)
            snapshot = connection.scalar(text("SELECT pg_export_snapshot()"))
            run_tool(dump_tool, ["--no-password", "--format=custom", "--snapshot", snapshot,
                                 "--file", str(archive)], pg_env)
            counts = {table: connection.scalar(text(f"SELECT count(*) FROM public.{table}")) for table in tables}
            fingerprints = baseline_fingerprints(connection, tables)
            originals, unavailable = copy_owned_pdfs(connection, root)
    finally:
        engine.dispose()

    run_tool(restore_tool, ["--list", str(archive)], clean_env)
    run_tool(restore_tool, ["--file", os.devnull, str(archive)], clean_env)
    manifest = {"revision": revision, "baseline_tables": list(tables), "target_fingerprint": target_fingerprint(raw),
                "created_at_utc": now.isoformat(), "baseline_rows": counts, "baseline_fingerprints": fingerprints,
                "dump_sha256": checksum(archive), "dump_size_bytes": archive.stat().st_size,
                "pdfs": originals, "unavailable_pdfs": unavailable}
    (root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Verified TEST backup: {root}")
    print(f"Revision {revision}; PDF files saved: {len(originals)}; unavailable: {unavailable}.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", type=Path, required=True)
    args = parser.parse_args()
    try:
        backup(args.pg_bin.resolve())
    except (TestDatabaseSafetyError, RuntimeError) as error:
        print(str(error))
        return 2
    except Exception as error:
        print(f"TEST backup failed: {type(error).__name__}.")
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
