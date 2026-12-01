# Chuẩn bị database test riêng, không đụng production

Yêu cầu mới chỉ cho ghi dữ liệu kiểm thử trên database test/Neon branch riêng. Transaction rollback trên production vẫn không đáp ứng yêu cầu này. Các bộ test đã được đổi để từ chối dùng lại database của ứng dụng.

## Thao tác trên Neon Console

1. Đăng nhập Neon Console, chọn project StudyAI đang dùng.
2. Mở **Branches** ở thanh bên. Giữ nguyên branch hiện tại; không chọn Reset, Delete, Restore hoặc Set as default.
3. Nếu chưa có branch test, chọn **New branch** hoặc **Create branch**, đặt tên `studyai-test`, chọn branch hiện có làm nguồn. Chọn **Current data** nếu cần sao chép cả schema đã triển khai và bản ghi revision Alembic. Branch con là bản sao độc lập với branch nguồn. Nếu console yêu cầu nâng gói hoặc xác nhận khoản phí, dừng ở bước đó; không cần mua dịch vụ để tiếp tục phần code. [Hướng dẫn branch chính thức](https://neon.com/docs/manage/branches).
4. Chọn branch `studyai-test` → **Connect** → chọn database và role của branch này → sao chép connection string. Phải kiểm tra menu branch đang là `studyai-test` trước khi copy. Không copy URL từ branch production/main đang dùng. [Kết nối branch](https://neon.com/docs/manage/branches#connect-to-a-branch).
5. Trong VS Code mở `D:\DACN2\backend\.env.test`, dán connection string vào giá trị `TEST_DATABASE_URL`. Chỉ sau khi xác nhận đúng branch test mới đổi `TEST_DATABASE_CONFIRMED=true`.

Không gửi chuỗi kết nối trong chat hoặc ảnh chụp; file này đã được Git ignore. Không thay `backend/.env`: ứng dụng bình thường vẫn dùng cấu hình hiện có. `.env.test` chỉ dành cho công cụ kiểm thử.

## Xác minh cấu hình

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py
```

Preflight chỉ đọc trên target test sau khi xác minh cấu hình, không chạy migration hoặc in password/URL. Nó chấp nhận revision `20261127_0001` với 10 bảng, `20261130_0002` với 13 bảng hoặc `20261130_0003` với 16 bảng. Dùng `--require-flashcards` để kiểm tra schema Flashcard và `--require-study-plans` để kiểm tra schema lộ trình. URL pooled/direct hoặc role khác nhưng vẫn cùng database sẽ bị chặn. Việc xác nhận branch trên Console vẫn bắt buộc; so sánh URL không thay thế kiểm tra nguồn dữ liệu.

Nếu schema/revision không khớp, chưa chạy tests và không tự chạy migration. Cần kiểm tra lại branch đã sao chép đúng schema hiện có.

## Migration Flashcard (chờ duyệt)

Migration đề xuất `20261130_0002` chỉ thêm ba bảng Flashcard, không sửa/xóa bảng hiện có. Chưa chạy migration trên Neon. Sau khi chủ dự án xem xét và chấp thuận migration, chỉ áp dụng lên branch TEST đã xác nhận:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/upgrade_flashcards_test.py --apply-reviewed-migration
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-flashcards
```

Không chạy các lệnh này trước khi branch test được xác nhận; tuyệt đối không dùng URL production. Migration downgrade bị khóa để tránh xóa dữ liệu học tập.

Script nâng cấp ở trên truyền kết nối TEST đã kiểm tra trực tiếp vào Alembic. Không chạy lệnh Alembic thông thường: `backend/.env` vẫn chứa URL của ứng dụng, không phải URL test. Sau khi kiểm tra Flashcard, áp dụng tiếp migration lộ trình **chỉ trên cùng branch TEST**:

```powershell
.\.venv\Scripts\python.exe scripts/upgrade_study_plans_test.py --apply-reviewed-migration
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-study-plans
```

## Chạy tests sau khi preflight đạt

```powershell
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -W error
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

Nhóm pytest tiếp tục rollback dữ liệu test, nhưng chỉ trên database/branch test đã xác nhận. Không có TEST_DATABASE_URL thì ghi `SKIPPED / NOT TESTED`, không tự fallback sang DATABASE_URL.

Kiểm tra PDF sau khi khởi động lại tiến trình backend:

```powershell
.\.venv\Scripts\python.exe scripts/check_pdf_restart.py
```

Bài này cần commit dữ liệu để hai tiến trình backend độc lập nhìn thấy cùng tài liệu. Nó chỉ dùng DB test, tạo tài khoản/môn/PDF gắn nhãn test và giữ chúng để xem xét, không tự xóa các record. File và kết quả nằm trong `backend/.test-artifacts/restart-...`. Không ghi kết quả PASS nếu thiếu database test hoặc không kiểm tra được file sau restart.

## Chạy thử UI trên database test, không đổi `.env` production

Sau khi preflight đạt:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000
```

Server này chỉ dùng TEST_DATABASE_URL, có khóa JWT test riêng và giữ storage tại `backend/.test-artifacts/manual-backend/storage` qua các lần restart. Không tự xóa record và không đổi file `.env`. Token test không dùng chung khóa ký với production.

Chỉ bật `FLASHCARDS_ENABLED=true` cho tiến trình test sau khi migration 0002 đã được duyệt và áp dụng trên đúng branch test. Để tránh gửi PDF ra ngoài, giữ `FLASHCARDS_AI_ENABLED=false` và `AI_ENABLED=false` trong lúc kiểm tra chức năng thủ công.

Trong terminal Expo, chỉ đặt URL cho phiên terminal đó (thay IP ví dụ bằng IPv4 Wi-Fi của máy tính):

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://<IP_WIFI_CUA_MAY_TINH>:18000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:18000'
npx.cmd expo start --clear
```

Điện thoại và máy tính cùng Wi-Fi, dùng Expo Go tương thích SDK 58. Thử tạo môn/upload bằng tài khoản test, dừng backend bằng Ctrl+C rồi chạy lại đúng lệnh để kiểm tra mở lại PDF. Đóng terminal test hoặc xóa các biến phiên bằng `Remove-Item Env:EXPO_PUBLIC_API_URL` và `Remove-Item Env:EXPO_PUBLIC_WEB_API_URL` trước khi dùng lại cấu hình thường. Không thay đổi biến môi trường Windows lâu dài.
