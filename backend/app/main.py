from fastapi import FastAPI

from app.api.router import router
from app.core.config import APP_TITLE, APP_VERSION


def create_app() -> FastAPI:
    application = FastAPI(
        title=APP_TITLE,
        version=APP_VERSION,
        description="Giai đoạn 1: khởi tạo backend, chỉ cung cấp health check.",
    )
    application.include_router(router)
    return application


app = create_app()
