"""Read-only catalog/vector audit. Never prints URLs, keys, owners or content."""
from pathlib import Path
import sys
import json
import math

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sqlalchemy import create_engine, text
from app.core.config import settings
from app.core.database import normalized_database_url


def main():
    if not settings.database_url:
        print('NOT TESTED: database not configured.')
        return 2
    engine = create_engine(normalized_database_url(settings.database_url), hide_parameters=True,
                           connect_args={'connect_timeout': 8})
    try:
        with engine.connect() as connection, connection.begin():
            connection.execute(text('SET TRANSACTION READ ONLY'))
            connection.execute(text("SET LOCAL statement_timeout='8000ms'"))
            version = connection.scalar(text("SELECT extversion FROM pg_extension WHERE extname='vector'"))
            column_type = connection.scalar(text("""SELECT format_type(a.atttypid,a.atttypmod)
                FROM pg_attribute a WHERE a.attrelid='public.document_chunks'::regclass
                AND a.attname='embedding' AND NOT a.attisdropped"""))
            dimensions = connection.execute(text('SELECT vector_dims(embedding), count(*) FROM document_chunks WHERE embedding IS NOT NULL GROUP BY 1')).all()
            print('pgvector extension:', version)
            print('embedding column:', column_type)
            print('Stored dimensions/counts:', [tuple(row) for row in dimensions])
            print('Target:', settings.embedding_dimensions, 'dimensions')
            print('DDL compatible:', column_type == 'vector' or column_type == f'vector({settings.embedding_dimensions})')
            probe = json.dumps([1/math.sqrt(settings.embedding_dimensions)] * settings.embedding_dimensions)
            dimension, norm, distance = connection.execute(text('SELECT vector_dims(CAST(:v AS vector)), vector_norm(CAST(:v AS vector)), CAST(:v AS vector) <=> CAST(:v AS vector)'), {'v':probe}).one()
            print('Read-only vector cast/cosine probe:', dimension, 'dimensions; unit norm:', abs(norm-1)<1e-5, '; self distance zero:', abs(distance)<1e-5)
            print('Read-only audit; existing vector model identity cannot be inferred from dimension.')
        return 0
    except Exception as error:
        print('NOT TESTED: audit failed:', type(error).__name__)
        return 2
    finally:
        engine.dispose()


if __name__ == '__main__':
    raise SystemExit(main())
