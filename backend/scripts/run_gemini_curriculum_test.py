"""Serve a separately approved, request-capped Gemini curriculum trial on Neon TEST."""
import argparse
from contextvars import ContextVar
import json
from pathlib import Path
import re
import socket
import sys
from threading import Timer
from time import monotonic
from unittest.mock import patch
from uuid import UUID

import uvicorn
from sqlalchemy.orm import Session

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.api.dependencies import get_db
from app.core import database
from app.core.config import settings
from app.main import create_app
from app.services import gemini_provider, study_curriculum as curriculum
from app.services.ai_provider import AIProviderError
from app.services.document_summary import save
from scripts.run_gemini_demo import TEST_ROOT, demo_key
from testing.database import assert_supported_test_schema, create_test_engine, database_identity, test_database_url
from testing.gemini_budget import BudgetTransport, MODELS, guarded_sdk
from testing.gemini_demo_ledger import DemoLedger


ACTIVE = ContextVar("gemini_curriculum_call", default=False)
LEDGER = TEST_ROOT / "gemini-study-curriculum-v2.sqlite3"
SINGLE_LEDGER = TEST_ROOT / "gemini-study-curriculum-single-v1.sqlite3"
PILOT_LEDGER = TEST_ROOT / "gemini-study-curriculum-two-step-pilot-v1.sqlite3"


def scoped_pilot_ledger(base: Path, profile: str) -> Path:
    return base.with_name(f"{base.stem}-{profile[:16]}{base.suffix}")


def require_curriculum_operation():
    if not ACTIVE.get():
        raise AIProviderError("Phiên TEST chỉ cho phép Gemini phân tích lộ trình đã duyệt.", status_code=403)


class CurriculumTransport(BudgetTransport):
    def handle_request(self, request):
        require_curriculum_operation()
        return super().handle_request(request)

    def reserve(self, request, kind):
        if kind != "chat" or len(request.content) > curriculum.WIRE_BYTES:
            raise AIProviderError("Yêu cầu vượt phạm vi hoặc giới hạn dữ liệu đã duyệt.", status_code=413)
        tokens = json.loads(request.content).get("generationConfig", {}).get("maxOutputTokens")
        allowed = ({curriculum.LESSON_OUTPUT_TOKENS} if self.budget.limits["chat"] == 1 else
                   {curriculum.MAP_OUTPUT_TOKENS, curriculum.REDUCE_OUTPUT_TOKENS, curriculum.LESSON_OUTPUT_TOKENS})
        if type(tokens) is not int or tokens not in allowed:
            raise AIProviderError("Thiếu giới hạn token đã duyệt.", status_code=403)
        self.budget.reserve(kind, len(request.content))


def generate(messages, *, max_output_tokens, record_usage=None):
    token = ACTIVE.set(True)
    try:
        return gemini_provider.complete(messages, max_output_tokens=max_output_tokens, record_usage=record_usage,
                                        response_schema=curriculum.response_schema(messages[0]["content"]))
    finally:
        ACTIVE.reset(token)


def serve(args):
    raw = test_database_url()
    if database_identity(raw)[:2] == database_identity(settings.database_url)[:2]:
        raise ValueError("Neon TEST must use a separate endpoint")
    key = demo_key()
    if not key or key == (settings.gemini_api_key or "").strip():
        raise ValueError("A separate GEMINI_DEMO_API_KEY is required")
    if curriculum.MODEL != MODELS["chat"]:
        raise ValueError("The existing transport must accept the approved model")
    limits = {"chat": args.approved_calls, "embedding": 0}
    ledger_path = SINGLE_LEDGER if args.single_request else LEDGER
    profile_scope = ["study-curriculum-single-v1" if args.single_request else "study-curriculum-v2",
                                 database_identity(raw), args.approval_id, args.scope_digest,
                                 limits, curriculum.MODEL, curriculum.MAP_INPUT_BYTES,
                                 curriculum.REDUCE_INPUT_BYTES, curriculum.LESSON_INPUT_BYTES,
                                 curriculum.WIRE_BYTES, curriculum.MAP_OUTPUT_TOKENS,
                                 curriculum.REDUCE_OUTPUT_TOKENS, curriculum.LESSON_OUTPUT_TOKENS]
    if args.single_request:
        profile_scope.append(curriculum.SINGLE_INPUT_BYTES)
    if args.two_step_pilot:
        profile_scope[0] = "study-curriculum-two-step-pilot-v1"
        profile_scope.extend([str(args.draft_id), curriculum.VALIDATION_VERSION,
                              curriculum.MAP_SYSTEM, curriculum.LESSON_SYSTEM])
    profile = curriculum.digest(profile_scope)
    if args.two_step_pilot:
        ledger_path = scoped_pilot_ledger(PILOT_LEDGER, profile)
    signing_key = (TEST_ROOT / "jwt-test.key").read_text(encoding="utf-8").strip()
    engine = create_test_engine()
    try:
        with engine.connect() as connection:
            assert_supported_test_schema(connection, require_study_goals=True,
                                         require_study_curriculum=not (args.single_request or args.two_step_pilot))
        with socket.socket() as listener:
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            listener.bind(("127.0.0.1", args.port))
            ledger = DemoLedger(ledger_path, profile, initialize=args.initialize_ledger, limits=limits)
            with patch.multiple(settings, ai_provider="gemini", ai_enabled=False, gemini_api_key=key,
                                gemini_chat_model=curriculum.MODEL, jwt_secret_key=signing_key,
                                ai_timeout_seconds=120 if args.single_request or args.two_step_pilot else settings.ai_timeout_seconds,
                                storage_dir=TEST_ROOT / "storage", study_plans_enabled=True, study_goals_enabled=True,
                                flashcards_enabled=True, flashcards_ai_enabled=False), \
                    patch.object(database, "engine", engine), \
                    patch.object(gemini_provider, "require_ai_enabled", require_curriculum_operation), \
                    guarded_sdk(ledger, transport_factory=CurriculumTransport):
                app = create_app()
                app.state.curriculum_scope = args.scope_digest
                def record_usage(usage):
                    target = ledger_path.with_suffix(".usage.json")
                    if args.two_step_pilot:
                        used = limits["chat"] - ledger.status()["remaining"]["chat"]
                        target = ledger_path.with_suffix(f".step-{used}.usage.json")
                    save(target, usage)
                    print(json.dumps({"usage": usage}), flush=True)

                def run_generation(messages, *, max_output_tokens):
                    return generate(messages, max_output_tokens=max_output_tokens,
                                    record_usage=record_usage if args.single_request or args.two_step_pilot else None)

                app.state.curriculum_generate = run_generation
                app.state.curriculum_single = args.single_request
                app.state.curriculum_call_limit = args.approved_calls
                app.state.curriculum_pilot_draft = args.draft_id if args.two_step_pilot else None

                def session():
                    with Session(engine) as db:
                        yield db

                app.dependency_overrides[get_db] = session
                server = uvicorn.Server(uvicorn.Config(app, workers=1, access_log=False))

                def expire():
                    ledger.session_ended.set()
                    server.should_exit = True

                timer = Timer(args.seconds, expire)
                ledger.deadline = monotonic() + args.seconds
                print(json.dumps(ledger.status()), flush=True)
                timer.start()
                try:
                    server.run(sockets=[listener])
                    return 0 if server.started else 2
                finally:
                    timer.cancel()
    finally:
        engine.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scope-digest", required=True)
    parser.add_argument("--approval-id", required=True)
    parser.add_argument("--approved-calls", type=int, choices=range(1, curriculum.MAX_CALLS + 1), required=True)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--single-request", action="store_true")
    modes.add_argument("--two-step-pilot", action="store_true")
    parser.add_argument("--draft-id", type=UUID)
    parser.add_argument("--initialize-ledger", action="store_true")
    parser.add_argument("--port", type=int, default=18000)
    parser.add_argument("--seconds", type=int, choices=range(60, 1801), default=900, metavar="60–1800")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{64}", args.scope_digest) or not args.approval_id.strip():
        parser.error("A scope digest and explicit approval reference are required")
    if args.single_request and (args.approved_calls != 1 or args.seconds > 900):
        parser.error("The single-request trial requires exactly one generation and at most 900 seconds")
    if args.two_step_pilot and (args.approved_calls != 2 or args.seconds > 900 or args.draft_id is None):
        parser.error("The two-step pilot requires exactly two generations, a draft ID and at most 900 seconds")
    try:
        return serve(args)
    except Exception as error:
        print("Curriculum TEST stopped:", type(error).__name__)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
