from fastapi import APIRouter

from app.core.config import APP_VERSION, SERVICE_NAME
from app.schemas.health import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Liveness only: không xác nhận kết nối Firebase hoặc nhà cung cấp AI."""
    return HealthResponse(status="ok", service=SERVICE_NAME, version=APP_VERSION)
