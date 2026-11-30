import logging
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings

logger = logging.getLogger(__name__)


def normalized_database_url(database_url: str) -> str:
    url = database_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url.removeprefix("postgres://")
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgresql://")

    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    if parsed.hostname and parsed.hostname.endswith(".neon.tech"):
        query.setdefault("sslmode", ["require"])
    normalized_query = urlencode(
        {key: values[-1] for key, values in query.items()}
    )
    return urlunparse(parsed._replace(query=normalized_query))


def create_database_engine() -> Engine | None:
    if not settings.database_url:
        return None
    return create_engine(
        normalized_database_url(settings.database_url),
        pool_pre_ping=True,
        pool_recycle=1800,
    )


engine = create_database_engine()
SessionLocal = (
    sessionmaker(autocommit=False, autoflush=False, bind=engine)
    if engine is not None
    else None
)


def database_status() -> dict[str, str | bool]:
    if engine is None:
        return {
            "configured": False,
            "connected": False,
            "status": "disabled",
        }

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {
            "configured": True,
            "connected": True,
            "status": "ok",
        }
    except Exception as error:
        logger.error(
            "PostgreSQL health check failed (%s)",
            type(error).__name__,
        )
        return {
            "configured": True,
            "connected": False,
            "status": "error",
        }
