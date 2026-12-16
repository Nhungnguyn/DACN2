import pytest
import os
import subprocess
import sys

from app.core.config import BACKEND_DIR

from testing.database import TestDatabaseSafetyError, database_identity, validate_test_target


def test_missing_target_or_missing_confirmation_never_falls_back_to_production():
    production = "postgresql://user:secret@ep-prod.example.neon.tech/app"
    with pytest.raises(TestDatabaseSafetyError, match="NOT TESTED"):
        validate_test_target(None, production, True)
    with pytest.raises(TestDatabaseSafetyError, match="CONFIRMED"):
        validate_test_target("postgresql://user:secret@ep-test.example.neon.tech/app", production, False)


@pytest.mark.parametrize("test_url", [
    "postgresql://user:other-secret@ep-prod.example.neon.tech/app",
    "postgresql+psycopg://other-role:secret@ep-prod-pooler.example.neon.tech/app?sslmode=require",
    "postgres://user:secret@EP-PROD.example.neon.tech:5432/app",
])
def test_same_database_rejected_despite_role_password_scheme_or_pooler(test_url):
    with pytest.raises(TestDatabaseSafetyError, match="Từ chối"):
        validate_test_target(test_url, "postgresql://user:secret@ep-prod.example.neon.tech/app", True)


def test_explicitly_confirmed_separate_branch_or_database_is_accepted():
    production = "postgresql://user:secret@ep-prod.example.neon.tech/app"
    branch = "postgresql://user:secret@ep-test.example.neon.tech/app"
    database = "postgresql://user:secret@ep-prod.example.neon.tech/studyai_test"
    assert validate_test_target(branch, production, True) == branch
    assert validate_test_target(database, production, True) == database


@pytest.mark.parametrize("value", ["not-a-url", "sqlite:///file.db", "postgresql://user:secret@/db"])
def test_invalid_config_errors_do_not_include_credentials(value):
    with pytest.raises(TestDatabaseSafetyError) as error:
        database_identity(value)
    assert "secret" not in str(error.value)


@pytest.mark.parametrize("script", ["check_test_database.py", "check_pdf_restart.py", "run_test_backend.py", "upgrade_flashcards_test.py", "upgrade_study_plans_test.py"])
def test_test_cli_refuses_invalid_target_without_windows_encoding_error(script):
    result = subprocess.run([sys.executable, f"scripts/{script}"], cwd=BACKEND_DIR,
        env={**os.environ, "TEST_DATABASE_URL": "invalid-test-target", "TEST_DATABASE_CONFIRMED": "true"},
        capture_output=True, encoding="utf-8", timeout=20)
    assert result.returncode == 2
    assert "UnicodeEncodeError" not in result.stderr
    assert "invalid-test-target" not in result.stdout


def test_reviewed_test_migration_still_refuses_invalid_database_target():
    result = subprocess.run([sys.executable,"scripts/upgrade_flashcards_test.py","--apply-reviewed-migration"],cwd=BACKEND_DIR,
        env={**os.environ,"TEST_DATABASE_URL":"invalid-test-target","TEST_DATABASE_CONFIRMED":"true"},
        capture_output=True,encoding="utf-8",timeout=20)
    assert result.returncode == 2
    assert "invalid-test-target" not in result.stdout
    assert "UnicodeEncodeError" not in result.stderr


def test_study_plan_migration_refuses_invalid_target_even_with_explicit_flag():
    result=subprocess.run([sys.executable,"scripts/upgrade_study_plans_test.py","--apply-reviewed-migration"],cwd=BACKEND_DIR,
        env={**os.environ,"TEST_DATABASE_URL":"invalid-test-target","TEST_DATABASE_CONFIRMED":"true"},
        capture_output=True,encoding="utf-8",timeout=20)
    assert result.returncode==2 and "invalid-test-target" not in result.stdout


def test_study_goal_chain_refuses_application_target_even_with_explicit_flag(tmp_path):
    target = "postgresql://other:configured-secret@ep-example-pooler.example.neon.tech/app"
    result = subprocess.run([sys.executable, "scripts/upgrade_study_goals_test.py", "--apply-reviewed-migrations",
        "--backup-manifest", str(tmp_path / "manifest.json")], cwd=BACKEND_DIR,
        env={**os.environ, "DATABASE_URL": "postgresql://role:application-secret@ep-example.example.neon.tech/app",
             "TEST_DATABASE_URL": target, "TEST_DATABASE_CONFIRMED": "true"},
        capture_output=True, encoding="utf-8", timeout=20)
    assert result.returncode == 2
    assert "Từ chối" in result.stdout
    assert "secret" not in result.stdout + result.stderr
