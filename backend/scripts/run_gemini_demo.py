"""Opt-in Gemini demo, with a separate ledger and a single approved Neon TEST PDF."""

import argparse
import json
import os
from pathlib import Path
import socket
import sys
import threading
import time
from unicodedata import normalize
from unittest.mock import patch
from uuid import UUID

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

from dotenv import dotenv_values
from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.orm import Session
import uvicorn

from app.api.dependencies import get_db
from app.core import database
from app.core.config import settings
from app.main import create_app
from testing.database import assert_supported_test_schema, create_test_engine, database_identity, test_database_url
from testing.gemini_budget import MODELS, guarded_sdk
from testing.gemini_demo import DemoScope, digest, install_demo_routes
from testing.gemini_demo_ledger import BYTES_PER_CALL, BYTES_PER_MINUTE, DemoLedger, DemoTransport, LIMITS, OUTPUT_TOKENS, RPM


# Use the existing TEST signing key and PDF storage, with an independent ledger.
TEST_ROOT = BACKEND / ".test-artifacts" / "manual-backend"
LEDGER = TEST_ROOT / "gemini-demo-v1.sqlite3"
REPORT_LEDGER = TEST_ROOT / "gemini-demo-report-dacn1-v1.sqlite3"
REPORT_TITLE = "Báo cáo ĐACN 1"
REPORT_LIMITS = {"chat": 30, "embedding": 34}
QUIZ_PILOT_LEDGER = TEST_ROOT / "gemini-quiz-pilot-dacn1-v1.sqlite3"
QUIZ_PILOT_LIMITS = {"chat": 1, "embedding": 0}
QUIZ_PILOT_OPERATIONS = {"suggest": {"chat": 1}}
QUIZ_PILOT_PAGE_START = 18
QUIZ_PILOT_PAGE_END = 19
QUIZ_PILOT_CHUNKS = 3
QUIZ_PILOT_CHARACTERS = 3032
DEFENSE_LEDGER = TEST_ROOT / "gemini-defense-smoke-v1.sqlite3"
DEFENSE_LIMITS = {"chat": 4, "embedding": 2}
DEFENSE_OPERATIONS = {"ask": {"chat": 2, "embedding": 2}, "suggest": {"chat": 1}, "advance": {"chat": 1}}


def demo_key():
    values = dotenv_values(BACKEND / ".env.test", encoding="utf-8-sig")
    return (os.environ.get("GEMINI_DEMO_API_KEY") or values.get("GEMINI_DEMO_API_KEY") or "").strip()


def serve(args, engine, scope, key, open_ledger):
    if not key or key == (settings.gemini_api_key or "").strip():
        raise ValueError("DEMO requires a dedicated key in GEMINI_DEMO_API_KEY")
    signing_key = (TEST_ROOT / "jwt-test.key").read_text(encoding="utf-8").strip()
    if not signing_key:
        raise ValueError("The existing TEST signing key is required")
    settings.jwt_secret_key = signing_key
    database.engine = engine

    def session_dependency():
        with Session(engine) as db:
            yield db

    # Bind before initializing an approved ledger so a busy port cannot leave a new ledger behind.
    with socket.socket() as listener:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        listener.bind((args.host, args.port))
        ledger = open_ledger()
        app = create_app()
        app.dependency_overrides[get_db] = session_dependency
        close_indexing = install_demo_routes(
            app, engine, scope, ledger,
            defense_smoke=getattr(args, "defense_smoke", False),
            quiz_pilot=getattr(args, "quiz_pilot", False),
        )
        server = uvicorn.Server(uvicorn.Config(app, workers=1, access_log=False))
        def expire():
            ledger.session_ended.set()
            server.should_exit = True

        timer = threading.Timer(args.seconds, expire)
        with patch.multiple(settings, ai_enabled=True, gemini_api_key=key), guarded_sdk(ledger, transport_factory=DemoTransport):
            try:
                print("GEMINI DEMO on separately confirmed Neon TEST.", flush=True)
                print(json.dumps(ledger.status()), flush=True)
                ledger.deadline = time.monotonic() + args.seconds
                timer.start()
                server.run(sockets=[listener])
                return 0 if server.started else 2
            finally:
                timer.cancel()
                close_indexing()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--owner", type=UUID, required=True)
    parser.add_argument("--document", type=UUID, required=True)
    parser.add_argument("--inspect", action="store_true", help="Validate PDF, chunks and embeddings read-only; no ledger or Gemini")
    parser.add_argument("--pdf-sha256")
    parser.add_argument("--chunks-sha256")
    parser.add_argument("--approval-id")
    parser.add_argument("--initialize-approved-ledger", action="store_true")
    parser.add_argument("--report-dacn1", action="store_true", help="Use the independent ledger for the approved Báo cáo ĐACN 1")
    parser.add_argument("--quiz-pilot", action="store_true", help="Allow one Quiz generation from Báo cáo ĐACN 1 pages 18–19 only.")
    parser.add_argument("--defense-smoke", action="store_true", help="Use the approved two chats, one quiz and one summary on TEST.")
    parser.add_argument("--host", choices=["127.0.0.1", "0.0.0.0"], default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18000)
    parser.add_argument("--seconds", type=int, choices=range(60, 3601), default=1800, metavar="60–3600")
    args = parser.parse_args()
    if args.defense_smoke and not args.report_dacn1:
        parser.error("Defense smoke requires --report-dacn1")
    if args.quiz_pilot and (not args.report_dacn1 or args.defense_smoke):
        parser.error("Quiz pilot requires --report-dacn1 and cannot be combined with --defense-smoke")
    if args.inspect and args.initialize_approved_ledger:
        parser.error("Inspection cannot initialize a ledger")
    if not args.inspect and not (args.approval_id and args.pdf_sha256 and args.chunks_sha256):
        parser.error("Running the demo requires an approval ID and both reviewed fingerprints")

    try:
        key = demo_key()
        identity = database_identity(test_database_url())
        with patch.multiple(settings, ai_enabled=False, ai_provider="gemini", gemini_chat_model=MODELS["chat"],
            gemini_embed_model=MODELS["embedding"], gemini_embed_dimension=768, ai_embedding_batch_size=4,
            storage_dir=TEST_ROOT / "storage", flashcards_enabled=args.defense_smoke, study_plans_enabled=args.defense_smoke,
            study_goals_enabled=args.defense_smoke, flashcards_ai_enabled=False):
            engine = create_test_engine()
            try:
                with engine.connect() as conn, conn.begin():
                    conn.execute(text("SET TRANSACTION READ ONLY"))
                    revision = assert_supported_test_schema(conn, require_study_curriculum=args.defense_smoke)
                    with Session(bind=conn) as db:
                        scope, metadata = DemoScope.inspect(db, args.owner, args.document, TEST_ROOT)
                        if args.quiz_pilot:
                            from app.models.study import DocumentChunk
                            pilot_chunks = db.scalars(select(DocumentChunk).where(
                                DocumentChunk.document_id == args.document,
                                DocumentChunk.user_id == args.owner,
                                DocumentChunk.page_start >= QUIZ_PILOT_PAGE_START,
                                DocumentChunk.page_end <= QUIZ_PILOT_PAGE_END,
                            ).order_by(DocumentChunk.chunk_index)).all()
                            pilot_scope = {
                                "page_start": QUIZ_PILOT_PAGE_START,
                                "page_end": QUIZ_PILOT_PAGE_END,
                                "chunks": len(pilot_chunks),
                                "characters": sum(len(chunk.text) for chunk in pilot_chunks),
                                "all_embedded": all(chunk.embedding is not None for chunk in pilot_chunks),
                            }
                is_report = normalize("NFC", metadata["title"]).strip().casefold() == REPORT_TITLE.casefold()
                if is_report != args.report_dacn1:
                    raise HTTPException(409, "Hãy dùng --report-dacn1 đúng với PDF Báo cáo ĐACN 1.")
                if args.defense_smoke and (metadata["embedded"] != 102 or metadata["chunks"] != 102):
                    raise ValueError("Defense smoke requires all 102 verified embeddings.")
                if args.quiz_pilot and (
                    metadata["page_count"] != 59
                    or metadata["chunks"] != 102
                    or metadata["embedded"] != 102
                    or pilot_scope["chunks"] != QUIZ_PILOT_CHUNKS
                    or pilot_scope["characters"] != QUIZ_PILOT_CHARACTERS
                    or not pilot_scope["all_embedded"]
                ):
                    raise ValueError("Quiz pilot PDF scope changed; no request was sent.")
                ledger_path = (QUIZ_PILOT_LEDGER if args.quiz_pilot else
                               DEFENSE_LEDGER if args.defense_smoke else
                               REPORT_LEDGER if is_report else LEDGER)
                request_limits = (QUIZ_PILOT_LIMITS if args.quiz_pilot else
                                  DEFENSE_LIMITS if args.defense_smoke else
                                  REPORT_LIMITS if is_report else LIMITS)
                limits = {"requests": request_limits, "rpm": RPM, "body_bytes": BYTES_PER_CALL,
                          "bytes_per_minute": BYTES_PER_MINUTE, "generation_output_tokens": OUTPUT_TOKENS}
                operation_limits = (QUIZ_PILOT_OPERATIONS if args.quiz_pilot else
                                    DEFENSE_OPERATIONS if args.defense_smoke else None)
                if operation_limits is not None:
                    limits["operations"] = operation_limits
                if args.inspect:
                    print(json.dumps({"test_revision": revision, "scope": metadata, "models": MODELS,
                        "embedding_dimensions": 768, "embedding_batch_size": 4,
                        "pdf_sha256": scope.pdf_sha256, "chunks_sha256": scope.chunks_sha256,
                        "demo_key_present": bool(key), "demo_key_distinct": bool(key and key != (settings.gemini_api_key or "").strip()),
                        "quiz_pilot_scope": pilot_scope if args.quiz_pilot else None,
                        "ledger_path": str(ledger_path.relative_to(BACKEND)),
                        "limits": limits, "demo_ledger_exists": ledger_path.exists()}))
                    return 0
                if (args.pdf_sha256, args.chunks_sha256) != (scope.pdf_sha256, scope.chunks_sha256):
                    raise ValueError("PDF or chunk fingerprint changed since approval")
                profile = digest(["gemini-demo-v1", args.approval_id, identity, str(scope.owner), str(scope.document),
                    scope.pdf_sha256, scope.chunks_sha256, MODELS, 768, limits])
                return serve(args, engine, scope, key, lambda: DemoLedger(
                    ledger_path, profile, initialize=args.initialize_approved_ledger, limits=request_limits,
                    operation_limits=operation_limits))
            finally:
                engine.dispose()
    except HTTPException as error:
        print("Demo validation failed:", error.detail)
    except Exception as error:
        # Never print driver exceptions, DSNs, API keys or request payloads.
        print("Demo preflight or startup failed:", type(error).__name__)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
