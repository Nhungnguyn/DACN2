"""Inspect or approve PDFs, or serve one reusable multi-document Gemini TEST instance."""

import argparse
import json
import math
from pathlib import Path
import sys
from unittest.mock import patch
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.run_gemini_demo import TEST_ROOT, demo_key, serve

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from testing.database import assert_supported_test_schema, create_test_engine, database_identity, test_database_url
from testing.gemini_budget import MODELS
from testing.gemini_demo import DemoScope, digest
from testing.gemini_demo_ledger import BYTES_PER_CALL, BYTES_PER_MINUTE, OUTPUT_TOKENS, RPM
from testing.gemini_multi_ledger import MultiLedger, OWNER_LIMITS, TOTAL_LIMITS


LEDGER = TEST_ROOT / "gemini-multi-test-v1.sqlite3"
BATCH_SIZE = 4


def main():
    parser = argparse.ArgumentParser()
    modes = parser.add_subparsers(dest="mode", required=True)
    inspect = modes.add_parser("inspect", help="Inspect an owned PDF and estimate calls, read-only")
    approve = modes.add_parser("approve", help="Record an explicitly approved PDF and its independent budget")
    for mode in (inspect, approve):
        mode.add_argument("--owner", required=True, type=UUID)
        mode.add_argument("--document", required=True, type=UUID)
    approve.add_argument("--pdf-sha256", required=True)
    approve.add_argument("--chunks-sha256", required=True)
    approve.add_argument("--approval-id", required=True)
    approve.add_argument("--embedding", required=True, type=int, choices=range(0, OWNER_LIMITS["embedding"] + 1), metavar="0–80")
    approve.add_argument("--generation", required=True, type=int, choices=range(1, OWNER_LIMITS["chat"] + 1), metavar="1–50")
    approve.add_argument("--initialize-ledger", action="store_true")
    server = modes.add_parser("serve", help="Serve approved PDFs on a separate Neon TEST database")
    server.add_argument("--host", choices=["127.0.0.1", "0.0.0.0"], default="127.0.0.1")
    server.add_argument("--port", type=int, default=18000)
    server.add_argument("--seconds", type=int, choices=range(60, 3601), default=1800, metavar="60–3600")
    server.add_argument("--initialize-ledger", action="store_true",
                        help="Initialize an empty multi-document ledger; every PDF still requires approval")
    args = parser.parse_args()

    try:
        if not settings.database_url:
            raise ValueError("Application database identity is required for the TEST comparison")
        identity = database_identity(test_database_url())
        profile = digest(["multi-test-v1", identity, MODELS, 768, BATCH_SIZE, TOTAL_LIMITS, OWNER_LIMITS,
                          RPM, BYTES_PER_CALL, BYTES_PER_MINUTE, OUTPUT_TOKENS])
        with patch.multiple(settings, ai_enabled=False, ai_provider="gemini", gemini_chat_model=MODELS["chat"],
            gemini_embed_model=MODELS["embedding"], gemini_embed_dimension=768, ai_embedding_batch_size=BATCH_SIZE,
            storage_dir=TEST_ROOT / "storage", flashcards_enabled=False, study_plans_enabled=False,
            flashcards_ai_enabled=False):
            engine = create_test_engine()
            try:
                with engine.connect() as conn, conn.begin():
                    conn.execute(text("SET TRANSACTION READ ONLY"))
                    revision = assert_supported_test_schema(conn)
                    if args.mode != "serve":
                        with Session(bind=conn) as db:
                            scope, metadata = DemoScope.inspect(db, args.owner, args.document, TEST_ROOT)
                if args.mode == "serve":
                    return serve(args, engine, None, demo_key(), lambda: MultiLedger(
                        LEDGER, profile, initialize=args.initialize_ledger))
                missing = metadata["chunks"] - metadata["embedded"]
                minimum_embedding = math.ceil(missing / BATCH_SIZE)
                if args.mode == "inspect":
                    print(json.dumps({"test_revision": revision, "scope": metadata, "models": MODELS,
                        "missing_embedding_calls": minimum_embedding, "pdf_sha256": scope.pdf_sha256,
                        "chunks_sha256": scope.chunks_sha256, "total_ceiling": TOTAL_LIMITS,
                        "owner_ceiling": OWNER_LIMITS, "ledger_exists": LEDGER.exists()}))
                    return 0
                if (args.pdf_sha256, args.chunks_sha256) != (scope.pdf_sha256, scope.chunks_sha256):
                    raise HTTPException(409, "PDF hoặc chunks đã đổi kể từ khi kiểm tra.")
                if not args.approval_id.strip() or args.embedding < minimum_embedding:
                    raise HTTPException(409, "Mã phê duyệt hoặc ngân sách embedding không hợp lệ cho số đoạn còn thiếu.")
                ledger = MultiLedger(LEDGER, profile, initialize=args.initialize_ledger)
                ledger.approve(scope, args.approval_id, args.embedding, args.generation)
                print("Approval stored. No Gemini request sent.")
                return 0
            finally:
                engine.dispose()
    except HTTPException as error:
        print("Multi-document TEST:", error.detail)
    except Exception as error:
        print("Multi-document TEST failed:", type(error).__name__)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
