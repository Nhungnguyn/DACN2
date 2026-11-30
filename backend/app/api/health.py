from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.core.config import APP_VERSION, SERVICE_NAME
from app.core.database import database_status
from app.schemas.database import DatabaseHealthResponse
from app.schemas.health import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Liveness only: không xác nhận kết nối PostgreSQL hoặc nhà cung cấp AI."""
    return HealthResponse(status="ok", service=SERVICE_NAME, version=APP_VERSION)


@router.get(
    "/health/db",
    response_model=DatabaseHealthResponse,
    responses={503: {"model": DatabaseHealthResponse}},
)
def database_health() -> DatabaseHealthResponse | JSONResponse:
    """Không trả host, database name, chuỗi kết nối hoặc mật khẩu."""
    status = database_status()
    if not status["connected"]:
        return JSONResponse(status_code=503, content=status)
    return DatabaseHealthResponse(**status)
