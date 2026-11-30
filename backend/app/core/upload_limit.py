from starlette.responses import JSONResponse

from app.core.config import settings


class UploadLimitMiddleware:
    """Cap multipart bodies before parsing, including requests without Content-Length."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        is_upload = scope["type"] == "http" and scope["method"] == "POST" and scope["path"].startswith("/subjects/") and scope["path"].endswith("/documents")
        if not is_upload:
            return await self.app(scope, receive, send)
        maximum = settings.pdf_max_bytes + 1024 * 1024
        headers = dict(scope.get("headers", []))
        try:
            length = int(headers.get(b"content-length", b"0"))
        except ValueError:
            return await JSONResponse({"detail": "Content-Length không hợp lệ."}, status_code=400)(scope, receive, send)
        if length > maximum:
            return await JSONResponse({"detail": "Yêu cầu tải file vượt giới hạn dung lượng."}, status_code=413)(scope, receive, send)
        count = 0

        async def limited_receive():
            nonlocal count
            message = await receive()
            if message["type"] == "http.request":
                count += len(message.get("body", b""))
                if count > maximum:
                    from starlette.exceptions import HTTPException
                    raise HTTPException(413, "Yêu cầu tải file vượt giới hạn dung lượng.")
            return message

        return await self.app(scope, limited_receive, send)
