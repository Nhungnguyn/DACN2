"""Read-only PostgreSQL preflight; never prints connection credentials."""

import sys
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import inspect, text

from app.core.config import settings
from app.core.database import engine


def main() -> int:
    if not settings.database_url or engine is None:
        print("DATABASE_URL configured: no")
        return 2

    parsed_url = urlparse(settings.database_url)
    if not parsed_url.hostname or not parsed_url.hostname.endswith(".neon.tech"):
        print("Neon host: no")
        print("Refusing to inspect a non-Neon database target.")
        return 2

    try:
        with engine.connect() as connection:
            identity = connection.execute(
                text(
                    "SELECT current_database(), current_schema(), "
                    "current_setting('server_version')"
                )
            ).one()
            extension = connection.execute(
                text(
                    "SELECT extname FROM pg_extension WHERE extname = 'vector'"
                )
            ).scalar_one_or_none()
            inspector = inspect(connection)
            table_names = sorted(inspector.get_table_names(schema="public"))
            foreign_keys = sum(
                len(inspector.get_foreign_keys(table, schema="public"))
                for table in table_names
                if table != "alembic_version"
            )
            primary_keys = sum(
                bool(inspector.get_pk_constraint(table, schema="public").get("constrained_columns"))
                for table in table_names
                if table != "alembic_version"
            )

        print("Neon host: yes")
        print("Database:", identity[0])
        print("Schema:", identity[1])
        print("PostgreSQL version:", identity[2])
        print("pgvector enabled:", "yes" if extension == "vector" else "no")
        print("Public tables:", ", ".join(table_names) if table_names else "(none)")
        print("Application table count:", len(set(table_names) - {"alembic_version"}))
        print("Primary-key table count:", primary_keys)
        print("Foreign-key count:", foreign_keys)
        return 0
    except Exception as error:
        print("Database preflight failed:", type(error).__name__)
        return 1


if __name__ == "__main__":
    sys.exit(main())
