# Tích hợp FastAPI với Neon PostgreSQL

## Trạng thái

Đã chuẩn bị SQLAlchemy, Alembic, psycopg 3 và pgvector; định nghĩa 10 bảng nghiệp vụ, migration ban đầu, kết nối SSL cho Neon và endpoint `/health/db`.

Preflight chỉ đọc đã kết nối Neon thành công tới database `neondb`, schema `public`, branch `br-still-sound-bizor06c`. Tại preflight, chưa có bảng ứng dụng và extension `vector` chưa được bật. Chưa chạy migration hoặc thay đổi database. Thiết kế dùng `CITEXT` cho email và cần extension `citext` trước khi tạo bảng.

## Cấu hình cục bộ

1. Mở Neon Console -> project `studyai-dacn2` -> **Connection details**.
2. Chọn database/role đúng cho đồ án, copy connection string (ưu tiên pooled connection cho ứng dụng).
3. Nếu cần cấu hình mới, chỉ điền connection string vào `backend/.env` cục bộ:

```dotenv
DATABASE_URL=postgresql://<role>:<password>@<host>.neon.tech/<database>?sslmode=require
```

Không gửi chuỗi kết nối trong chat, terminal output, screenshot hoặc frontend. `.env` bị Git ignore; không commit file này.

## Trình tự an toàn

Từ PowerShell:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts\check_database.py
```

Preflight chỉ đọc và báo database/schema/version, extension, bảng và số PK/FK; không in server host hay credentials. Trước khi chạy migration, xác nhận đúng project/branch/database và không có bảng ứng dụng cần giữ. Chỉ chạy migration sau khi đã duyệt thay đổi:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe scripts\check_database.py
```

Migration từ chối nếu schema `public` đã có bảng ứng dụng ngoài `alembic_version`. Không chạy downgrade tự động.

## Endpoint

Khởi động backend:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

`GET http://127.0.0.1:8000/health` chỉ kiểm tra API. `/health/db` trả trạng thái DB, không trả URL hay mật khẩu; nếu DB chưa cấu hình hoặc chưa kết nối thì trả HTTP 503.

## Embedding vector

`document_chunks.embedding` dùng `vector` không chỉ định dimension. Chưa tạo vector index. Chọn mô hình embedding và kích thước vector trước khi ghi embedding/index.

## Kiểm thử và trạng thái

- `pip check`: đạt.
- `pytest -q -W error`: 7 tests passed.
- `scripts/smoke_health.py`: `/health` trả HTTP 200.
- PostgreSQL DDL compile: 10 bảng nghiệp vụ (sau khi đồng bộ model và migration).
- Alembic head/history: đạt.
- Neon connection: preflight chỉ đọc đạt; branch xác nhận là `br-still-sound-bizor06c`.
- Extension và migration thực tế: chưa thay đổi; cần phê duyệt riêng trước khi chạy migration.
