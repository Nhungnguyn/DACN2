# Backend FastAPI — Giai đoạn 1

Python đang có trên máy: 3.10.9. Môi trường riêng nằm tại `D:\DACN2\backend\.venv`, không cài package vào Python hệ thống.

```text
app/
  main.py          App factory và đối tượng ASGI app
  core/config.py   Tên dịch vụ và phiên bản
  api/router.py    Tổng hợp router theo tính năng
  api/health.py    GET /health
  schemas/         Response model
tests/             Kiểm thử hợp đồng endpoint và OpenAPI
```

Chưa tạo module Firebase/PDF/AI rỗng để tránh hiểu nhầm là đã triển khai. Khi có chức năng, bổ sung module theo từng giai đoạn.

## Cài đặt và chạy trên PowerShell

```powershell
cd D:\DACN2\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --no-cache-dir -r requirements-lock.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Bỏ qua bước tạo venv nếu đã tồn tại. `requirements-lock.txt` ghi phiên bản chính xác đã dùng kiểm tra (gồm công cụ phát triển); `requirements.txt` và `requirements-dev.txt` mô tả các phụ thuộc trực tiếp. Khi chủ động nâng phiên bản, cài từ `requirements-dev.txt`, kiểm thử rồi cập nhật lock; không nâng tự động khi chạy app.

Kiểm tra ở terminal thứ hai:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

Kết quả hợp đồng:

```json
{"status":"ok","service":"study-assistant-api","version":"0.1.0"}
```

`/docs` là Swagger UI, `/openapi.json` là hợp đồng máy đọc được. Nhấn Ctrl+C ở terminal server để dừng.

## Kiểm thử

```powershell
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe scripts/smoke_health.py
```

TestClient gọi ứng dụng ASGI thật trong cùng tiến trình, không gọi dịch vụ Firebase/AI. `scripts/smoke_health.py` khởi động Uvicorn trên cổng loopback tạm thời, gọi HTTP thật, kiểm tra JSON rồi dừng đúng tiến trình vừa tạo.

## Giới hạn

- `/health` là liveness của backend; không chứng minh Firebase/AI sẵn sàng.
- Chỉ lắng nghe loopback cho phát triển; chưa thêm CORS vì Flutter chưa gọi API.
- Chưa có xác thực, nghiệp vụ người dùng, giới hạn request hoặc xử lý PDF. Không triển khai công khai trước khi bổ sung bảo vệ ở các giai đoạn sau.
- Không tự tạo `.env` chứa khóa, không lưu service account trong source.

Cách khởi tạo và kiểm thử tham khảo tài liệu chính thức [FastAPI First Steps](https://fastapi.tiangolo.com/tutorial/first-steps/) và [FastAPI Testing](https://fastapi.tiangolo.com/tutorial/testing/).
