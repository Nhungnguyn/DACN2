"""Isolated real FastAPI/ORM test app. SQLite and explicit AI/vector test adapters.

Never use this as the application entrypoint or as proof of PostgreSQL/Gemini.
All artifacts must be supplied by a test; no environment database is connected.
"""
from contextlib import contextmanager,ExitStack
from datetime import datetime,timezone
import json
from pathlib import Path
import secrets
from unittest.mock import patch
from uuid import UUID

import httpx
from pgvector.sqlalchemy import Vector
from sqlalchemy import create_engine,event,select
from sqlalchemy.dialects.postgresql import CITEXT,JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.types import JSON,TypeDecorator


class UUIDListJSON(TypeDecorator):
    impl=JSON
    cache_ok=True
    def process_bind_param(self,value,dialect):return [str(item) for item in value or []]
    def process_result_value(self,value,dialect):return [UUID(item) for item in value or []]


@compiles(Vector,"sqlite")
def vector_sqlite(*_,**__):return "TEXT"


@compiles(JSONB,"sqlite")
def json_sqlite(*_,**__):return "JSON"


@compiles(CITEXT,"sqlite")
def citext_sqlite(*_,**__):return "TEXT COLLATE NOCASE"


@contextmanager
def local_test_app(root):
    from app.api.dependencies import get_db
    from app.core import database
    from app.core.config import settings
    from app.db.base import Base
    from app.main import create_app
    from app.models import study,flashcards,study_plans  # noqa: F401
    from app.services import ai_provider,document_summary,quiz_learning,rag_chat
    from app.services import flashcards as cards
    from app.services.vector_retrieval import RetrievedChunk,_apply_scope,scoped_documents_statement
    root=Path(root).resolve();root.mkdir(parents=True,exist_ok=True)
    engine=create_engine(f"sqlite+pysqlite:///{root/'isolated.sqlite'}",connect_args={"check_same_thread":False})
    @event.listens_for(engine,"connect")
    def configure(connection,_):
        connection.execute("PRAGMA foreign_keys=ON")
        connection.create_function("jsonb_typeof",1,lambda value:"array" if isinstance(json.loads(value),list) else "object")
        connection.create_function("jsonb_array_length",1,lambda value:len(json.loads(value)))
        connection.create_function("vector_dims",1,lambda value:len(json.loads(value)))
        connection.create_function("vector_norm",1,lambda value:sum(v*v for v in json.loads(value))**0.5)
    class LocalSession(Session):pass
    @event.listens_for(LocalSession,"loaded_as_persistent")
    def utc_dates(_,record):
        # SQLite strips timezone offsets. This adapter simulates PostgreSQL UTC,
        # and is scoped to LocalSession rather than changing production types.
        for attribute in record.__mapper__.column_attrs:
            value=getattr(record,attribute.key)
            if isinstance(value,datetime) and value.tzinfo is None:setattr(record,attribute.key,value.replace(tzinfo=timezone.utc))
    # A SQLite-only type variant; PostgreSQL's UUID[] mapping is unchanged.
    column=study.Message.__table__.c.cited_chunk_ids
    if "sqlite" not in column.type._variant_mapping:
        column.type=column.type.with_variant(UUIDListJSON(),"sqlite")
    Base.metadata.create_all(engine)
    secret_file=root/"test-jwt.key"
    if not secret_file.exists():secret_file.write_text(secrets.token_urlsafe(48),encoding="utf-8")
    def session():
        with LocalSession(engine) as db:yield db
    def forbidden(*_,**__):raise RuntimeError("External AI/network forbidden in isolated local test")
    def complete(messages):
        data=json.loads(messages[-1]["content"])
        if "phase" in data:
            material=data["material"]
            identifiers=[piece["id"] for piece in material] if data["phase"]=="map_all_text" else [identifier for group in material for point in group for identifier in point["chunk_ids"]]
            return json.dumps({"points":[{"text":"MOCK AI: summary from supplied fixture sources.","chunk_ids":list(dict.fromkeys(identifiers))[:20]}]})
        sources=data.get("sources",[])
        if "required_questions" in data:
            return json.dumps({"questions":[{"prompt":f"MOCK AI question {i+1}","options":["A","B","C","D"],"correct_index":i%4,"explanation":"MOCK explanation from fixture","chunk_id":sources[0]["id"]} for i in range(data["required_questions"])]})
        if "maximum_cards" in data:
            return json.dumps({"cards":[{"question":"MOCK card","answer":"MOCK answer","chunk_id":sources[0]["id"]}]})
        return json.dumps({"answer":"MOCK AI: "+sources[0]["text"][:120],"citations":[sources[0]["id"]]})
    def retrieve(db,*,user_id,scope,query_embedding):
        # pgvector distance is replaced only in this test adapter. Owner/scope
        # selection is still executed by the real ORM on actual stored rows.
        query=select(study.DocumentChunk,study.Document).join(study.Document,study.Document.id==study.DocumentChunk.document_id).where(
            study.DocumentChunk.user_id==user_id,study.Document.user_id==user_id,study.DocumentChunk.embedding.is_not(None),
            study.Document.id.in_(scoped_documents_statement(user_id,scope)))
        rows=db.execute(_apply_scope(query,scope).order_by(study.DocumentChunk.chunk_index).limit(settings.rag_top_k)).all()
        return [RetrievedChunk(id=c.id,document_id=d.id,title=d.title,page_start=c.page_start,page_end=c.page_end,text=c.text,distance=0.0) for c,d in rows]
    try:
        with ExitStack() as patches:
            for name,value in {"ai_provider":"mock","ai_enabled":True,"ai_embedding_dimensions":768,
                "flashcards_enabled":True,"study_plans_enabled":True,"study_goals_enabled":True,"flashcards_ai_enabled":False,
                "storage_dir":root/"storage","jwt_secret_key":secret_file.read_text(encoding="utf-8"),
                "cors_origins":["http://127.0.0.1:18111","http://127.0.0.1:18116"]}.items():
                patches.enter_context(patch.object(settings,name,value))
            patches.enter_context(patch.object(database,"engine",engine))
            patches.enter_context(patch.object(ai_provider,"urlopen",forbidden))
            patches.enter_context(patch.object(httpx.HTTPTransport,"handle_request",forbidden))
            for module in (rag_chat,document_summary,quiz_learning,cards):patches.enter_context(patch.object(module,"complete_chat",complete))
            patches.enter_context(patch.object(rag_chat,"embed_texts",lambda texts,**_:[[1.0]+[0.0]*767 for text in texts]))
            patches.enter_context(patch.object(rag_chat,"retrieve_relevant_chunks",retrieve))
            app=create_app();app.dependency_overrides[get_db]=session
            yield app
    finally:engine.dispose()
