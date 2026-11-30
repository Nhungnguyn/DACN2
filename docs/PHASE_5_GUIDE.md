# Giai đoạn 5 — chạy và kiểm tra môn học/PDF

> **Quy định hiện tại:** chỉ ghi dữ liệu test trên database/Neon branch test riêng. Chuẩn bị theo [TEST_DATABASE_SETUP.md](TEST_DATABASE_SETUP.md) trước khi chạy integration, Chrome E2E hoặc kiểm tra upload sau restart. Thiếu cấu hình, các công cụ sẽ trả `NOT TESTED`/skip; không fallback production. Xem [báo cáo mới](PHASE_5_VERIFICATION_2026_11_30.md) để biết phần đã kiểm chứng và chưa kiểm chứng.

## Công nghệ hiện tại

React Native + Expo SDK 58 + TypeScript, Expo Router; FastAPI; PostgreSQL/pgvector trên Neon. Không dùng Firebase. Flutter cũ vẫn được giữ nguyên. Không thay migration `20261127_0001` và không cần schema mới.

## Cấu hình và chạy backend

`backend/.env` hiện chứa cấu hình database và JWT cục bộ; giữ bí mật, không đưa vào frontend hoặc Git. Các giá trị mới là tùy chọn, có mặc định:

```dotenv
STORAGE_DIR=storage
PDF_MAX_BYTES=20971520
PDF_MAX_PAGES=200
PDF_PROCESSING_TIMEOUT_SECONDS=30
```

Đường dẫn tương đối tính từ `backend`, vì vậy mặc định file ở `D:\DACN2\backend\storage`. Không nằm trong web public và không chứa file nhị phân trong PostgreSQL.

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m pip install --no-cache-dir -r requirements-lock.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Host `0.0.0.0` cho phép thiết bị trong mạng LAN truy cập để phát triển. Không tự mở firewall hoặc triển khai public. Nếu Windows hỏi, chỉ cho phép ứng dụng trên mạng riêng bạn tin cậy. Nếu chỉ chạy web cùng máy, có thể dùng `--host 127.0.0.1`.

Mở `http://127.0.0.1:8000/docs`; kiểm tra `/health` và `/health/db`. Không chạy `alembic upgrade`, downgrade hay reset trong quy trình này.

## Chạy Expo Go trên điện thoại thật

`mobile-rn/.env` đã được tạo nếu trước đó chưa có, dùng IP Wi-Fi phát hiện trên máy là `192.168.1.17`. Đây chỉ là địa chỉ API công khai trong LAN, không chứa database URL hoặc JWT secret:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.17:8000
EXPO_PUBLIC_WEB_API_URL=http://localhost:8000
```

Nếu đổi Wi-Fi hoặc IP, sửa biến đầu tiên theo IPv4 của card Wi-Fi từ `ipconfig`. Android Emulator có thể dùng `http://10.0.2.2:8000`; không dùng `localhost` cho điện thoại thật. Điện thoại và máy tính cần cùng Wi-Fi. Thử mở `http://192.168.1.17:8000/health` trên trình duyệt điện thoại trước để kiểm tra kết nối LAN.

```powershell
cd D:\DACN2\mobile-rn
npm.cmd install
npx.cmd expo start --clear
```

Mở Expo Go tương thích SDK 58 và quét QR. DocumentPicker và SecureStore có trong Expo Go SDK phù hợp; không tạo/sửa native folders bằng tay. Với máy hiện tại, Node 25.9.0 gây cảnh báo engine; dự án yêu cầu dải Node 22/24/26 phù hợp package. Chưa tự cài hoặc thay Node trên Windows.

Trên Chrome cùng máy, dùng `npm.cmd run web` và truy cập `http://localhost:8081`. Biến `EXPO_PUBLIC_WEB_API_URL` cho phép web dùng hostname localhost nhất quán với cookie; không dùng URL LAN cho API web khi trang đang mở trên localhost. Origin web khác cần bổ sung chính xác vào `CORS_ORIGINS` ở backend (JSON array), rồi khởi động lại backend. Không dùng wildcard cho credential cookies.

PowerShell có thể chặn `npm.ps1`; dùng `npm.cmd`/`npx.cmd` như trên, không đổi execution policy.

## Kịch bản kiểm tra thủ công

1. Đăng ký tài khoản, đăng nhập; sau thành công tới trang chủ với số liệu thật của tài khoản.
2. Môn học → Thêm môn học → nhập tên/mô tả → Lưu. Xem môn ở danh sách và Neon. Tên trống hoặc trùng trong cùng tài khoản được từ chối.
3. Mở môn → Sửa thông tin → lưu và kiểm tra lại. Bộ lọc tìm kiếm áp dụng trên những bản ghi đã tải; dùng Tải thêm khi còn trang.
4. Chọn và tải PDF lên. Nếu hủy picker, không tạo tài liệu. Máy chủ kiểm tra bytes thực tế, không chỉ tên file/MIME.
5. PDF text: chờ thông báo lưu và trích xuất, mở thẻ tài liệu, xem các đoạn chữ và số trang nguồn.
6. PDF scan/trang trắng: file hợp lệ vẫn được lưu, trạng thái `failed` kèm thông báo cần OCR, không có text/chunks giả. PDF mã hóa, hỏng, quá trang hoặc quá dung lượng bị từ chối.
7. Thử đổi đuôi một file văn bản thành `.pdf`, thử file lớn hơn 20 MB: máy chủ phải từ chối và không tạo metadata/file cuối dư.
8. Xóa môn còn PDF: báo 409 và giữ dữ liệu. Xóa tài liệu: phải xác nhận; sau đó xóa môn rỗng. Tài liệu có quiz/hội thoại sẽ bị chặn xóa để giữ lịch sử.
9. Tài khoản B không thấy môn/tài liệu A; gọi trực tiếp API với ID của A và token B cũng trả 404.
10. Tắt mạng khi tải danh sách/upload: có lỗi, không hiển thị thành công giả. Thử lại khi mạng phục hồi. Nếu không chắc upload đã tới máy chủ, tải lại danh sách trước khi gửi lần nữa.
11. Phiên native dùng SecureStore cho refresh token; web dùng cookie HttpOnly. Access token ở RAM, request nhận 401 sẽ refresh một lần và thử lại. Không dùng AsyncStorage/localStorage cho refresh token.

## API

Tất cả endpoint dưới đây cần `Authorization: Bearer <access_token>`:

| Method | Path | Chức năng |
|---|---|---|
| GET / POST | `/subjects` | Danh sách có phân trang / tạo môn |
| GET / PATCH / DELETE | `/subjects/{id}` | Chi tiết / cập nhật / xóa môn rỗng |
| GET / POST | `/subjects/{id}/documents` | Danh sách PDF trong môn / upload multipart trường `file` |
| GET | `/documents` | Danh sách PDF của tài khoản, lọc `subject_id` |
| GET / DELETE | `/documents/{id}` | Metadata / xóa tài liệu |
| GET | `/documents/{id}/file` | Download có xác thực, không public URL |
| GET | `/documents/{id}/chunks` | Văn bản chia đoạn, không trả vector |
| GET | `/library/overview` | Số môn, số PDF, số đã trích xuất, tài liệu mới thêm |

Danh sách môn/tài liệu: `limit` 1–100, mặc định 100, `offset` >= 0. Chunks: mặc định 50, tối đa 100. HTTP 401: chưa đăng nhập/hết phiên; 404: không tồn tại hoặc không thuộc tài khoản; 409: xung đột/quan hệ dữ liệu; 413: quá dung lượng; 415: header bytes không phải PDF; 422: dữ liệu hoặc cấu trúc PDF không hợp lệ; 503: lỗi database/lưu trữ.

## Kiểm thử tự động

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m pytest -q -W error
```

Mặc định bỏ qua bài cần Neon. Chỉ chạy khi cấu hình backend đúng database hiện có:

```powershell
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -W error
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

Các test ghi thật vào PostgreSQL trong giao dịch ngoài và rollback khi kết thúc, không DDL, không tạo/xóa bảng, không giữ tài khoản test. File của pytest nằm trong thư mục tạm riêng.

```powershell
cd D:\DACN2\mobile-rn
npm.cmd run lint
npx.cmd tsc --noEmit
npx.cmd expo export --platform web --output-dir dist-phase5
```

Kiểm thử Chrome E2E (cần Chrome có sẵn, các cổng 18000/18081/18082 trống):

```powershell
$env:EXPO_PUBLIC_WEB_API_URL='http://127.0.0.1:18000'
npx.cmd expo export --platform web --output-dir dist-phase5-e2e
node scripts/browser-library-test.mjs
Remove-Item Env:EXPO_PUBLIC_WEB_API_URL
```

Server E2E chỉ bind loopback, dùng một transaction Neon rollback và thư mục `backend/.test-artifacts/browser-...` riêng. Access token test 3 giây để kiểm tra tự refresh, không thay TTL của server thật. Script đóng Chrome/server do nó tạo; không can thiệp cửa sổ Chrome cá nhân. Profile test và ảnh giữ trong thư mục artifacts đã ignore. Đây là test web ở Chrome, không thay thế xác minh Expo Go.

## Giới hạn và vận hành

- Chưa OCR, embedding, vector index, AI hay RAG truy xuất. Chunks có `embedding = NULL`.
- Trích xuất đồng bộ trong tiến trình con, mặc định timeout 30 giây và giới hạn tài nguyên pypdf; chưa có hàng đợi tác vụ, chống virus hay quota tài khoản cho triển khai public.
- Filesystem và PostgreSQL không có giao dịch phân tán. Upload lỗi thông thường rollback metadata và dọn file. Khi mất xác nhận commit/database không truy cập được, ưu tiên giữ file, ghi mã document để kiểm tra; không xóa mù.
- Xóa file dùng vùng cách ly trước commit; tên cách ly mang owner/document ID để khôi phục nếu tiến trình đột ngột dừng. Chạy `python scripts/check_storage.py` bằng venv để xem báo cáo đối soát chỉ đọc; không tự dọn file không rõ nguồn gốc.
- Storage cũ không theo định dạng quản lý mới được giữ nguyên; thao tác file có thể trả 409 yêu cầu rà soát thay vì di chuyển/xóa tự động.
- Đăng xuất thu hồi refresh token; access JWT đã cấp là stateless và có thể còn hiệu lực tới khi hết TTL. Không lưu mật khẩu vào DB dạng plaintext.

Nguồn API đã đối chiếu: [Expo DocumentPicker SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/document-picker/), [FastAPI file upload](https://fastapi.tiangolo.com/tutorial/request-files/), [pypdf extraction](https://pypdf.readthedocs.io/en/stable/user/extract-text.html), [pypdf configuration](https://pypdf.readthedocs.io/en/stable/modules/configuration.html).
