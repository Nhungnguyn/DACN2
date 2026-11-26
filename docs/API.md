# Hợp đồng API — Giai đoạn 1

Base URL cục bộ: `http://127.0.0.1:8000`.

## GET /health

Không cần token; không nhận body. HTTP `200`, `Content-Type: application/json`:

```json
{"status":"ok","service":"study-assistant-api","version":"0.1.0"}
```

`status` có giá trị `ok`; `service` là tên backend, `version` là phiên bản ứng dụng. Endpoint chỉ xác nhận tiến trình đang xử lý HTTP, không xác minh Firebase/Storage/AI. Không trả cấu hình máy, khóa bí mật hay thông tin cá nhân.

## Tài liệu tự sinh

- `GET /docs`: Swagger UI.
- `GET /redoc`: ReDoc.
- `GET /openapi.json`: OpenAPI schema.

Chưa có endpoint đăng nhập, môn học, tài liệu, AI hoặc quiz. Các hợp đồng đó được thiết kế trong giai đoạn tương ứng, cùng xác thực ID token và phân quyền. Chưa cho phép cross-origin từ Flutter web trong giai đoạn này; khi tích hợp phải giới hạn origin phát triển cụ thể.
