# Backend FastAPI — PostgreSQL/Neon

Authentication: [hướng dẫn API và chạy thử](../docs/PHASE_4_AUTH_GUIDE.md), [kết quả kiểm tra ngày 30/11/2026](../docs/PHASE_4_AUTH_REPORT.md). Giữ nguyên schema Neon và các API môn học/PDF hiện có.

Python đang có trên máy: 3.10.9. Môi trường riêng nằm tại `D:\DACN2\backend\.venv`, không cài package vào Python hệ thống.

```text
app/
  main.py          App factory và đối tượng ASGI app
  core/config.py   Cấu hình môi trường
  core/security.py Argon2, JWT và hash refresh token
  api/router.py    Tổng hợp router theo tính năng
  api/auth.py      Đăng ký, đăng nhập, refresh, logout, hồ sơ
  api/subjects.py  CRUD môn học theo tài khoản
  api/documents.py Upload, đọc và xóa PDF theo tài khoản
  services/auth.py Nghiệp vụ xác thực và lưu refresh token
  schemas/auth.py  Hợp đồng request/response xác thực
  api/health.py    GET /health
  schemas/         Response model
tests/             Kiểm thử hợp đồng endpoint và OpenAPI
```

Đã có API môn học và tài liệu PDF, lưu file cục bộ, trích xuất và chia đoạn bằng pypdf. Cấu trúc RAG và API đã được thêm nhưng chưa gọi provider thật; xem [hướng dẫn Giai đoạn 6](../docs/PHASE_6_RAG_GUIDE.md). Xem [hướng dẫn Giai đoạn 5](../docs/PHASE_5_GUIDE.md) và [kết quả kiểm thử](../docs/PHASE_5_REPORT.md). Không đổi schema hoặc migration đã triển khai.

## PostgreSQL và Neon

1. Chỉ sao chép `.env.example` thành `.env` nếu `backend/.env` chưa tồn tại; không ghi đè file cấu hình hiện có.
2. Thay `DATABASE_URL` bằng connection string lấy tại Neon Console -> Project -> Connection details. Không gửi URL có mật khẩu qua chat và không commit `.env`.
3. Với Neon, backend tự thêm `sslmode=require` nếu connection URL chưa có ssl mode.
4. Kiểm tra cấu hình và kết nối:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe scripts\check_database.py
Invoke-RestMethod http://127.0.0.1:8000/health/db
```

Chỉ chạy migration đầu tiên khi đã kiểm tra đúng database mới và schema `public` không có bảng ứng dụng cần giữ lại:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
```

Migration từ chối chạy nếu phát hiện bảng hiện hữu trong schema public (ngoại trừ `alembic_version`). Không chạy downgrade; migration đầu không cho phép rollback tự động để tránh xóa dữ liệu.

`document_chunks.embedding` dùng pgvector không khai báo dimension trong database. Backend hiện cấu hình dimension embedding 1536 theo model đề xuất; chưa tạo vector index.

Xem thêm hướng dẫn và trạng thái triển khai tại `docs/NEON_POSTGRES_IMPLEMENTATION.md`.

## Authentication

Backend cung cấp:

- `POST /auth/register`: đăng ký, Argon2id hash mật khẩu và tạo phiên.
- `POST /auth/login`: xác thực email/mật khẩu.
- `POST /auth/refresh`: thu hồi refresh token cũ và xoay token mới.
- `POST /auth/logout`: thu hồi refresh token.
- `GET /auth/me`: trả hồ sơ, yêu cầu `Authorization: Bearer <access_token>`.

Refresh token ngẫu nhiên chỉ trả một lần cho ứng dụng native; database chỉ lưu SHA-256 hash. Web nhận refresh token trong cookie HttpOnly, SameSite=Lax và Secure trên HTTPS; JavaScript không đọc được cookie. Access token dùng HS256 và thời hạn ngắn. Các endpoint xác thực cần `JWT_SECRET_KEY` riêng, tối thiểu 32 bytes, trong `backend/.env`; khóa đã tạo cục bộ không được đưa vào source hay frontend. `.env.example` chỉ là mẫu. Không dùng migration mới cho giai đoạn này vì các bảng `users` và `refresh_tokens` đã có.

`CORS_ORIGINS` mặc định cho Expo Web localhost trên cổng 8081/8083 (Expo có thể chọn cổng dự phòng nếu 8081 đang bận). CORS chỉ áp dụng cho client trình duyệt; Expo Go native không bị giới hạn bởi CORS. Khi triển khai Web, đặt biến này thành danh sách JSON chỉ gồm origin frontend tin cậy; không để wildcard khi dùng cookie credentials.

## AI RAG (Giai đoạn 6)

Các endpoint AI và dịch vụ RAG đã có trong source nhưng mặc định chưa gọi provider vì `AI_API_KEY` chưa được cấu hình. Chỉ khi người vận hành thêm key vào `backend/.env` và người dùng chủ động lập chỉ mục/hỏi mới phát sinh request có thể tính phí. Không đặt key ở mobile.

- Embedding đề xuất: `text-embedding-3-small`, dimension 1536; chat đề xuất: `gpt-4o-mini`. Đây là lựa chọn có thể cấu hình qua `.env`, chưa xác minh tích hợp thật và chưa tạo vector index.
- `document_chunks.embedding` vẫn dùng kiểu vector không dimension; code kiểm tra dimension theo cấu hình. Đổi model/dimension đòi hỏi lập chỉ mục lại toàn bộ chunks và cần migration/quy trình riêng trước khi triển khai.
- Upload PDF chỉ trích xuất text và lưu chunks; không tự gửi dữ liệu tới AI. Dùng `POST /documents/{id}/index` để chủ động tạo embedding.
- RAG chỉ truy xuất chunks trong tài khoản/phạm vi đã chọn; câu trả lời lưu citation chunk IDs và trả tài liệu/trang. Không có nguồn truy xuất thì backend trả lời rõ là chưa tìm thấy thông tin và không gọi chat model.
- Không chạy AI thật trong test suite; provider được mock. Tích hợp cần API key, lựa chọn provider cuối cùng và database/branch test riêng.

Xem [hướng dẫn RAG Giai đoạn 6](../docs/PHASE_6_RAG_GUIDE.md) để cấu hình và kiểm thử.

Kiểm thử:

```powershell
.\.venv\Scripts\python.exe -m pytest -q -W error
```

## Expo client

Trong `mobile-rn`, tạo file `.env` từ `.env.example` nếu chưa có và đặt `EXPO_PUBLIC_API_URL`. URL này không phải bí mật. Android Emulator dùng `http://10.0.2.2:8000`; điện thoại thật phải dùng IPv4 Wi-Fi của máy phát triển, không dùng `localhost`. Access token chỉ ở bộ nhớ; refresh token dùng SecureStore trên iOS/Android và cookie HttpOnly trên Web.

### Chạy trên điện thoại thật bằng Expo Go

1. Kết nối điện thoại và máy phát triển vào cùng mạng Wi-Fi.
2. Chạy `ipconfig`; lấy IPv4 của adapter Wi-Fi, ví dụ `192.168.1.17`.
3. Đặt `EXPO_PUBLIC_API_URL=http://<IPv4-Wi-Fi-của-máy>:8000` trong `mobile-rn/.env`. Thay placeholder bằng địa chỉ thật; không dùng `localhost` trên điện thoại.
4. Khởi động backend trên adapter Wi-Fi. Lệnh PowerShell sau chọn IPv4 hiện hành của adapter Wi-Fi:

```powershell
cd D:\DACN2\backend
$lanIp = Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
    $_.InterfaceAlias -like "Wi-Fi*" -and
    $_.AddressState -eq "Preferred" -and
    $_.IPAddress -notlike "169.254*"
} | Select-Object -First 1 -ExpandProperty IPAddress
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host $lanIp --port 8000
```

5. Ở `mobile-rn`, chạy `npm run start -- --go --host lan`; quét QR bằng Expo Go. Kiểm tra `http://<IPv4-Wi-Fi-của-máy>:8000/health` trên trình duyệt điện thoại.

Nếu điện thoại không kết nối được, kiểm tra cùng Wi-Fi, địa chỉ IPv4 và cổng 8000. Không tắt firewall; chỉ yêu cầu quản trị viên cho phép TCP 8000 (backend) và TCP 8081 (Metro) từ mạng nội bộ. Không dùng cấu hình LAN này trên mạng công cộng hoặc production; dùng HTTPS khi triển khai.

Refresh token được lưu bằng Expo SecureStore trên iOS/Android; access token chỉ nằm trong bộ nhớ ứng dụng. Trên Web, refresh token dùng cookie HttpOnly từ backend, không lưu trong AsyncStorage/localStorage. Với môi trường production, cấu hình `CORS_ORIGINS` chỉ cho phép origin frontend tin cậy và triển khai backend qua HTTPS.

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

TestClient gọi ứng dụng ASGI thật trong cùng tiến trình, không gọi PostgreSQL hoặc dịch vụ AI. `scripts/smoke_health.py` khởi động Uvicorn trên cổng loopback tạm thời, gọi HTTP thật, kiểm tra JSON rồi dừng đúng tiến trình vừa tạo.

## Giới hạn

- `/health` là liveness của backend; không chứng minh PostgreSQL/AI sẵn sàng.
- PDF được trích xuất bằng pypdf và chia chunks; file hiện lưu trên filesystem của backend, chưa có object storage/OCR.
- Chưa xác minh AI với provider thật; chưa có rate limiting đăng nhập, xác minh email hoặc khôi phục mật khẩu. Không triển khai công khai trước khi bổ sung các biện pháp production, HTTPS và quản lý secret phù hợp.
- Không tự tạo `.env` chứa khóa, không lưu service account trong source.

Cách khởi tạo và kiểm thử tham khảo tài liệu chính thức [FastAPI First Steps](https://fastapi.tiangolo.com/tutorial/first-steps/) và [FastAPI Testing](https://fastapi.tiangolo.com/tutorial/testing/).
