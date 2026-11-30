"""Freeze the selected design and compare it to the existing migration offline."""
import ast
import importlib.util
from pathlib import Path

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from app.core.config import BACKEND_DIR
from app.db.base import Base
from app.models import Flashcard, FlashcardDeck, FlashcardReview
from app.schemas.flashcards import CardInput, CardResponse, Rating, ReviewInput


def constraint_signature(constraint):
    common = (type(constraint).__name__, constraint.name)
    if isinstance(constraint, sa.CheckConstraint):
        return common + ("".join(str(constraint.sqltext).split()),)
    if isinstance(constraint, sa.ForeignKeyConstraint):
        return common + (tuple(constraint.columns.keys()), tuple(item.target_fullname for item in constraint.elements), constraint.ondelete)
    return common + (tuple(constraint.columns.keys()),)


def test_one_canonical_model_per_flashcard_table_and_no_study_definitions():
    classes = (FlashcardDeck, Flashcard, FlashcardReview)
    for model in classes:
        assert model.__module__ == "app.models.flashcards"
        assert Base.metadata.tables[model.__tablename__] is model.__table__
        assert sum(mapper.class_.__name__ == model.__name__ for mapper in Base.registry.mappers) == 1
    tree = ast.parse((BACKEND_DIR / "app/models/study.py").read_text(encoding="utf-8-sig"))
    assert not any(isinstance(node, ast.ClassDef) and node.name.startswith("Flashcard") for node in ast.walk(tree))
    assert {"topic","source_chunk_id","source_document_id","source_page"} <= CardInput.model_fields.keys()
    assert {"due_at","interval_minutes","repetitions","lapses","version"} <= CardResponse.model_fields.keys()
    assert {"rating","expected_version","request_id"} == ReviewInput.model_fields.keys()


def test_models_match_frozen_migration_columns_constraints_defaults_and_indexes(monkeypatch):
    path = BACKEND_DIR / "migrations/versions/20261130_0002_flashcards.py"
    spec = importlib.util.spec_from_file_location("frozen_flashcards", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    migrated = sa.MetaData()
    class RecordingOperations:
        def create_table(self, name, *elements, **kwargs):
            return sa.Table(name, migrated, *elements, **kwargs)
        def create_index(self, name, table, columns, **kwargs):
            return sa.Index(name, *(migrated.tables[table].c[column] for column in columns), **kwargs)
    monkeypatch.setattr(migration, "op", RecordingOperations())
    migration.upgrade()  # Records SQLAlchemy objects only. No engine/connection exists.
    dialect = postgresql.dialect()
    for name, expected in migrated.tables.items():
        actual = Base.metadata.tables[name]
        def columns(table):
            return {column.name: (str(column.type.compile(dialect=dialect)), column.nullable,
                str(column.server_default.arg) if column.server_default is not None else None)
                for column in table.columns}
        assert columns(actual) == columns(expected), name
        assert {constraint_signature(c) for c in actual.constraints} == {constraint_signature(c) for c in expected.constraints}, name
        assert {(i.name,tuple(i.columns.keys()),i.unique) for i in actual.indexes} == {(i.name,tuple(i.columns.keys()),i.unique) for i in expected.indexes}, name
