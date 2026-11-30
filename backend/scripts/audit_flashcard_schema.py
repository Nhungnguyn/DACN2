"""Read-only inspection, no migration, and no connection details in output."""
import argparse
from pathlib import Path
import sys

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import create_engine, inspect, text
from app.core.config import settings
from app.core.database import normalized_database_url
from testing.database import TestDatabaseSafetyError, create_test_engine


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--test", action="store_true")
    args = parser.parse_args()
    engine = None
    try:
        if args.test:
            engine = create_test_engine()
        elif settings.database_url:
            engine = create_engine(normalized_database_url(settings.database_url), hide_parameters=True,
                connect_args={"connect_timeout":5}, pool_pre_ping=True)
        else:
            print("NOT TESTED: application database is not configured.")
            return 2
        with engine.connect() as connection, connection.begin():
            connection.execute(text("SET TRANSACTION READ ONLY"))
            tables = set(inspect(connection).get_table_names(schema="public"))
            revisions = connection.scalars(text("SELECT version_num FROM alembic_version")).all() if "alembic_version" in tables else []
            print("Target:", "confirmed TEST" if args.test else "configured application database (read-only)")
            print("Alembic revisions:", ", ".join(revisions) or "not recorded")
            for name in ("flashcard_decks","flashcards","flashcard_reviews","study_plans","study_tasks","study_sessions"):
                print(name + ":", "present" if name in tables else "absent")
            print("Only this target was inspected. This does not establish migration status on other databases.")
        return 0
    except TestDatabaseSafetyError as error:
        print(str(error))
        return 2
    except Exception as error:
        print("NOT TESTED: read-only schema audit failed:", type(error).__name__)
        return 2
    finally:
        if engine is not None:
            engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
