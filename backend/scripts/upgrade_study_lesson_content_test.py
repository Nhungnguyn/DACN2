"""Apply only migration 0005 after a verified current-schema TEST recovery rehearsal."""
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
from testing.database import (
    STUDY_GOAL_SCHEMA_REVISION,
    STUDY_LESSON_SCHEMA_REVISION,
    TestDatabaseSafetyError,
    assert_supported_test_schema,
    create_test_engine,
    database_identity,
    schema_tables,
    test_database_url,
)


def baseline_rows(connection, tables: tuple[str, ...]) -> dict[str, int]:
    return {table: connection.scalar(text(f"SELECT count(*) FROM public.{table}")) for table in tables}


def verified_backup(manifest_path: Path, raw: str) -> tuple[dict, tuple[str, ...]]:
    manifest_path = manifest_path.resolve(strict=True)
    backup_root = (BACKEND / ".test-artifacts" / "test-backups").resolve()
    if not manifest_path.is_relative_to(backup_root) or manifest_path.name != "manifest.json":
        raise TestDatabaseSafetyError("Select the verified TEST backup manifest under .test-artifacts/test-backups.")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    backed_up_tables = tuple(manifest.get("baseline_tables") or manifest.get("baseline_fingerprints", {}).keys())
    expected_tables = schema_tables(STUDY_GOAL_SCHEMA_REVISION)
    archive = manifest_path.with_name("database.dump")
    if (
        manifest.get("revision") != STUDY_GOAL_SCHEMA_REVISION
        or set(backed_up_tables) != set(expected_tables)
        or len(backed_up_tables) != len(expected_tables)
        or manifest.get("target_fingerprint") != target_fingerprint(raw)
        or not archive.is_file()
        or archive.stat().st_size != manifest.get("dump_size_bytes")
        or checksum(archive) != manifest.get("dump_sha256")
        or set(manifest.get("baseline_rows", {})) != set(expected_tables)
        or set(manifest.get("baseline_fingerprints", {})) != set(expected_tables)
    ):
        raise TestDatabaseSafetyError("Backup does not match the confirmed TEST database at revision 0004.")

    proof_path = manifest_path.with_name("restore-proof.json")
    if not proof_path.is_file():
        raise TestDatabaseSafetyError("A successful rehearsal of this exact backup is required before migration.")
    proof = json.loads(proof_path.read_text(encoding="utf-8"))
    if (
        proof.get("revision") != STUDY_GOAL_SCHEMA_REVISION
        or proof.get("dump_sha256") != manifest["dump_sha256"]
        or proof.get("target_fingerprint") != manifest["target_fingerprint"]
        or proof.get("restored_tables") != len(expected_tables)
        or proof.get("protected_pdfs_verified") != len(manifest.get("pdfs", []))
        or not proof.get("password_login_verified")
    ):
        raise TestDatabaseSafetyError("Recovery proof does not match the current-schema TEST backup.")
    return manifest, expected_tables


def validate_lesson_table(connection) -> None:
    inspector = inspect(connection)
    primary = inspector.get_pk_constraint("study_lesson_contents", schema="public")
    foreign_keys = inspector.get_foreign_keys("study_lesson_contents", schema="public")
    checks = inspector.get_check_constraints("study_lesson_contents", schema="public")
    indexes = inspector.get_indexes("study_lesson_contents", schema="public")
    if primary.get("constrained_columns") != ["task_id"]:
        raise TestDatabaseSafetyError("The new lesson table has an unexpected primary key.")
    if not any(
        fk.get("name") == "fk_study_lesson_contents_task_owner"
        and fk.get("constrained_columns") == ["task_id", "user_id"]
        and fk.get("referred_table") == "study_tasks"
        and fk.get("referred_columns") == ["id", "user_id"]
        for fk in foreign_keys
    ):
        raise TestDatabaseSafetyError("The owner-scoped lesson foreign key is missing.")
    if not any(check.get("name") == "ck_study_lesson_contents_object" for check in checks):
        raise TestDatabaseSafetyError("The lesson JSON object check is missing.")
    if not any(
        index.get("name") == "ix_study_lesson_contents_user_task"
        and index.get("column_names") == ["user_id", "task_id"]
        for index in indexes
    ):
        raise TestDatabaseSafetyError("The owner/task lookup index is missing.")
    if connection.scalar(text("SELECT count(*) FROM public.study_lesson_contents")) != 0:
        raise TestDatabaseSafetyError("The new lesson table must remain empty during migration.")


def upgrade(manifest_path: Path) -> None:
    raw = test_database_url()
    if database_identity(raw) == database_identity(settings.database_url):
        raise TestDatabaseSafetyError("Migration requires a TEST database distinct from the application database.")
    manifest, starting_tables = verified_backup(manifest_path, raw)
    engine = create_test_engine()
    try:
        with engine.begin() as connection:
            connection.execute(text("SET LOCAL lock_timeout = '5s'"))
            connection.execute(text("SET LOCAL statement_timeout = '60s'"))
            connection.execute(text("SET LOCAL search_path = public"))
            connection.execute(text("LOCK TABLE public.alembic_version IN EXCLUSIVE MODE"))
            if assert_supported_test_schema(connection, require_study_goals=True) != STUDY_GOAL_SCHEMA_REVISION:
                raise TestDatabaseSafetyError("TEST is no longer at revision 0004.")
            actual_tables = set(inspect(connection).get_table_names(schema="public")) - {"alembic_version"}
            if actual_tables != set(starting_tables):
                raise TestDatabaseSafetyError("TEST table names changed after backup; no migration applied.")
            lock_list = ", ".join(f"public.{table}" for table in starting_tables)
            connection.execute(text(f"LOCK TABLE {lock_list} IN SHARE MODE"))
            target_paths = connection.execute(
                text("SELECT storage_path FROM public.documents WHERE title = :title"),
                {"title": "B\u00e1o c\u00e1o \u0110ACN 1"},
            ).scalars().all()
            backed_up_paths = {entry.get("path") for entry in manifest.get("pdfs", [])}
            if len(target_paths) != 1 or target_paths[0] not in backed_up_paths:
                raise TestDatabaseSafetyError("The approved Báo cáo ĐACN 1 PDF is missing from this verified backup.")
            if (
                baseline_rows(connection, starting_tables) != manifest["baseline_rows"]
                or baseline_fingerprints(connection, starting_tables) != manifest["baseline_fingerprints"]
            ):
                raise TestDatabaseSafetyError("TEST data changed after backup; refresh and rehearse the backup.")

            config = Config(str(BACKEND / "alembic.ini"))
            config.set_main_option("script_location", str(BACKEND / "migrations"))
            config.attributes["connection"] = connection
            command.upgrade(config, STUDY_LESSON_SCHEMA_REVISION)

            if assert_supported_test_schema(connection, require_study_curriculum=True) != STUDY_LESSON_SCHEMA_REVISION:
                raise TestDatabaseSafetyError("Migration did not reach revision 0005.")
            expected_tables = set(schema_tables(STUDY_LESSON_SCHEMA_REVISION)) | {"alembic_version"}
            if set(inspect(connection).get_table_names(schema="public")) != expected_tables:
                raise TestDatabaseSafetyError("Table names differ from the reviewed revision; rolling back.")
            if baseline_fingerprints(connection, starting_tables) != manifest["baseline_fingerprints"]:
                raise TestDatabaseSafetyError("Original TEST data changed; rolling back the migration.")
            validate_lesson_table(connection)
    finally:
        engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply-reviewed-migration", action="store_true")
    parser.add_argument("--backup-manifest", type=Path)
    args = parser.parse_args()
    if not args.apply_reviewed_migration or not args.backup_manifest:
        print("No migration run. Supply explicit approval and a matching verified 0004 backup manifest.")
        return 2
    try:
        upgrade(args.backup_manifest)
    except TestDatabaseSafetyError as error:
        print(str(error))
        return 2
    except Exception as error:
        print(f"TEST migration stopped: {type(error).__name__}. Check revision before retrying.")
        return 2
    print(
        "TEST migration committed: 20261216_0005, 18 application tables; "
        "all 17 pre-existing tables remain unchanged."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
