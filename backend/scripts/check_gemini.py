"""Check the configured Gemini models with no network activity by default."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings
from app.services import gemini_provider
from app.services.ai_provider import AIProviderError


def run(*, allow_live=False, confirm_free_tier=False):
    report = {
        "mode": "configuration-only",
        "provider": settings.ai_provider,
        "ai_enabled": settings.ai_enabled,
        "key_configured": bool((settings.gemini_api_key or "").strip()),
        "chat_model": settings.gemini_chat_model,
        "embedding_model": settings.gemini_embed_model,
        "embedding_dimension": settings.gemini_embed_dimension,
        "live_calls_attempted": 0,
        "checks": {},
    }
    if not allow_live:
        return report
    if not confirm_free_tier:
        return report | {"blocked": "Cần xác nhận quyền truy cập và hạn mức Free Tier của dự án Gemini."}
    if settings.ai_provider != "gemini" or not settings.ai_enabled or not report["key_configured"]:
        return report | {"blocked": "Cần bật AI, chọn provider Gemini và cấu hình khóa tại backend."}

    def check(name, operation):
        report["live_calls_attempted"] += 1
        try:
            report["checks"][name] = {"result": "PASS", **operation()}
            return True
        except AIProviderError as error:
            report["checks"][name] = {
                "result": "FAIL", "kind": error.kind, "status": error.upstream_status, "message": str(error),
            }
        except (ValueError, TypeError):
            report["checks"][name] = {"result": "FAIL", "kind": "unexpected_response"}
        return False

    def list_models():
        with gemini_provider.client() as client:
            # Access the first page directly so iterating never triggers another request.
            page = client.models.list(config={"page_size": 100}).page
            names = {model.name.removeprefix("models/") for model in page if model.name}
        return {
            "chat_listed_on_first_page": settings.gemini_chat_model.removeprefix("models/") in names,
            "embedding_listed_on_first_page": settings.gemini_embed_model.removeprefix("models/") in names,
        }

    def generate():
        raw = gemini_provider.complete(
            [{"role": "user", "content": 'Chỉ trả JSON {"ok":true}.'}], max_output_tokens=128,
        )
        result = json.loads(raw)
        if not isinstance(result, dict) or result.get("ok") is not True:
            raise ValueError("Unexpected response")
        return {}

    def embed():
        vectors = gemini_provider.embeddings(["StudyAI kiểm tra embedding."], task_type="RETRIEVAL_DOCUMENT")
        return {"dimension": len(vectors[0])}

    report["mode"] = "live-smoke"
    if check("list_models", list_models):
        check("generate", generate)
        check("embedding", embed)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-live", action="store_true", help="Send up to three requests with synthetic input.")
    parser.add_argument("--confirm-free-tier", action="store_true", help="Use after confirming project access and Free Tier.")
    args = parser.parse_args()
    report = run(allow_live=args.allow_live, confirm_free_tier=args.confirm_free_tier)
    print(json.dumps(report, ensure_ascii=True, indent=2))
    return 2 if "blocked" in report or any(check["result"] == "FAIL" for check in report["checks"].values()) else 0


if __name__ == "__main__":
    raise SystemExit(main())
