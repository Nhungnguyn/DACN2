"""Apply the reviewed 0002–0004 chain as one transaction on Neon TEST."""
import argparse
import json
from pathlib import Path
import sys

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.stdout.reconfigure(encoding="utf-8")

from app.core.config import settings
from backup_test_study_data import baseline_fingerprints, checksum, target_fingerprint
from check_test_database import BASE_TABLES
from testing.database import (BASE_SCHEMA_REVISION, STUDY_GOAL_SCHEMA_REVISION, TestDatabaseSafetyError,
                              assert_supported_test_schema, create_test_engine, database_identity, test_database_url)

NEW_TABLES = {"flashcard_decks", "flashcards", "flashcard_reviews", "study_plans", "study_tasks", "study_sessions", "study_goals"}


def counts(connection) -> dict[str, int]:
    return {table: connection.scalar(text(f"SELECT count(*) FROM public.{table}")) for table in BASE_TABLES}


def upgrade(manifest_path: Path) -> None:
    raw = test_database_url()
    if database_identity(raw)[:2] == database_identity(settings.database_url)[:2]:
        raise TestDatabaseSafetyError("Migration requires a TEST endpoint separate from the application endpoint.")
    target = target_fingerprint(raw)
    manifest_path = manifest_path.resolve(strict=True)
    backup_root = (BACKEND / ".test-artifacts" / "test-backups").resolve()
    if not manifest_path.is_relative_to(backup_root) or manifest_path.name != "manifest.json":
        raise TestDatabaseSafetyError("Select the verified backup manifest under .test-artifacts/test-backups.")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    archive = manifest_path.with_name("database.dump")
    if (manifest["revision"] != BASE_SCHEMA_REVISION or manifest["target_fingerprint"] != target
            or archive.stat().st_size != manifest["dump_size_bytes"] or checksum(archive) != manifest["dump_sha256"]):
        raise TestDatabaseSafetyError("Backup does not match the starting TEST database, revision or checksum.")
    proof = json.loads(manifest_path.with_name("restore-proof.json").read_text(encoding="utf-8"))
    if (proof["dump_sha256"] != manifest["dump_sha256"] or proof["target_fingerprint"] != target
            or proof["revision"] != BASE_SCHEMA_REVISION or proof["restored_tables"] != len(BASE_TABLES)
            or proof["protected_pdfs_verified"] != len(manifest["pdfs"]) or not proof["password_login_verified"]):
        raise TestDatabaseSafetyError("A successful rehearsal of this exact backup is required before migrating.")

    engine = create_test_engine()
    try:
        with engine.begin() as connection:
            connection.execute(text("SET LOCAL lock_timeout = '5s'"))
            connection.execute(text("SET LOCAL statement_timeout = '60s'"))
            connection.execute(text("SET LOCAL search_path = public"))
            connection.execute(text("LOCK TABLE public.alembic_version IN EXCLUSIVE MODE"))
            if assert_supported_test_schema(connection) != BASE_SCHEMA_REVISION:
                raise TestDatabaseSafetyError("TEST is no longer at 0001. Check the actual revision before proceeding.")
            table_list = ", ".join(f"public.{table}" for table in BASE_TABLES)
            connection.execute(text(f"LOCK TABLE {table_list} IN SHARE MODE"))
            if counts(connection) != manifest["baseline_rows"] or baseline_fingerprints(connection) != manifest["baseline_fingerprints"]:
                raise TestDatabaseSafetyError("TEST data changed after backup. Refresh the backup and rehearse it before upgrading.")
            config = Config(str(BACKEND / "alembic.ini"))
            config.set_main_option("script_location", str(BACKEND / "migrations"))
            config.attributes["connection"] = connection
            command.upgrade(config, STUDY_GOAL_SCHEMA_REVISION)
            assert_supported_test_schema(connection, require_study_goals=True)
            expected = set(BASE_TABLES) | NEW_TABLES | {"alembic_version"}
            if set(inspect(connection).get_table_names(schema="public")) != expected:
                raise TestDatabaseSafetyError("Table names did not match the reviewed schema. Rolling back the transaction.")
            if counts(connection) != manifest["baseline_rows"] or baseline_fingerprints(connection) != manifest["baseline_fingerprints"]:
                raise TestDatabaseSafetyError("Original table data changed. Rolling back the transaction.")
    finally:
        engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply-reviewed-migrations", action="store_true")
    parser.add_argument("--backup-manifest", type=Path)
    args = parser.parse_args()
    if not args.apply_reviewed_migrations or not args.backup_manifest:
        print("No migration run. Review docs/STUDYAI_TEST_MIGRATION.md and explicitly approve the TEST upgrade first.")
        return 2
    try:
        upgrade(args.backup_manifest)
    except TestDatabaseSafetyError as error:
        print(str(error))
        return 2
    except Exception as error:
        print(f"TEST upgrade failed: {type(error).__name__}. Check revision before any retry.")
        return 2
    print("TEST migration committed. Revision 20261216_0004; 17 application tables, all original table contents match the backup.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
