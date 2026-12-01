# Chạy và kiểm tra StudyAI

Ngày 01/12/2026. Backend mặc định vẫn tắt AI; không chạy migration production. Expo Go/Gemini với PDF thật chưa được xác minh. Các bước dưới dùng PowerShell, chỉ đặt biến cho terminal hiện tại.

## 1. Chạy lại kiểm thử an toàn trên máy

Backend không cần ghi Neon hoặc gọi AI:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m pytest -q
```

Kết quả đã ghi nhận: 186 passed, 24 skipped. Bài `test_local_end_to_end.py` dùng SQL/file/FastAPI thật nhưng SQLite riêng và AI mock. Không dùng nó để kết luận migration PostgreSQL hoặc Gemini thật PASS.

Frontend:

```powershell
cd D:\DACN2\mobile-rn
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
```

## 2. Chạy tự động luồng Expo Web với FastAPI thật và AI mock

Đóng các tiến trình test cũ trên 18115, 18116, 18117 nếu chính bạn đã chạy chúng. Script sẽ từ chối cổng đang bận, không tự tắt ứng dụng khác. Yêu cầu Google Chrome có sẵn ở đường dẫn chuẩn và Python virtualenv backend đã cài dependencies.

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_OFFLINE='1'
$env:EXPO_PUBLIC_API_URL='http://127.0.0.1:18115'
$env:EXPO_PUBLIC_WEB_API_URL='http://127.0.0.1:18115'
npx.cmd expo export --platform web --output-dir dist/completion-e2e
npm.cmd run test:completion:web
```

Script tự khởi động backend test riêng/Chrome headless, đăng ký, tạo môn, chọn PDF qua DocumentPicker, tóm tắt, tạo Quiz/làm bài/ôn sai/thống kê, sửa hồ sơ và mở lại app. SQL/file lưu riêng trong `backend/.test-artifacts/completion-<uuid>`; AI, embedding và vector distance đều mock, mọi output ghi rõ MOCK AI. Không kết nối Neon, không dùng Gemini key. Kết thúc script tắt các tiến trình do nó tạo. Không dùng backend test này làm server triển khai.

Nếu chạy trong sandbox của agent mà gặp `CDP timeout Page.enable`, bộ điều khiển Chrome chưa khởi tạo được; thử từ terminal Windows trực tiếp hoặc cấp quyền chạy trình duyệt ngoài sandbox. Không tăng quota, retry AI hay thay database để giải quyết lỗi điều khiển trình duyệt này.

Đóng terminal đó trước khi chạy app bình thường để không giữ URL 18115. `dist/completion-e2e` chỉ dành cho bài kiểm thử này, không publish nó làm bản ứng dụng thật.

## 3. Chuẩn bị Neon branch TEST trước kiểm thử PostgreSQL

Làm theo [TEST_DATABASE_SETUP.md](TEST_DATABASE_SETUP.md): Neon Console → project StudyAI → Branches → tạo branch `studyai-test` độc lập từ schema hiện có → Connect đúng branch test. Điền connection string **trên máy**, vào `backend/.env.test`, không gửi qua chat:

```dotenv
TEST_DATABASE_URL=<connection string của branch TEST>
TEST_DATABASE_CONFIRMED=true
```

Không dán URL ứng dụng production vào đây. Preflight không in URL hoặc mật khẩu:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py
```

Sau khi đọc cấu trúc trong các báo cáo migration và xác nhận target TEST, mới chạy:

```powershell
.\.venv\Scripts\python.exe scripts/upgrade_flashcards_test.py --apply-reviewed-migration
.\.venv\Scripts\python.exe scripts/upgrade_study_plans_test.py --apply-reviewed-migration
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-study-plans
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

Các script nâng cấp kiểm tra target và truyền kết nối TEST vào Alembic. Không thay bằng `alembic upgrade head` vì cấu hình thường vẫn dùng database ứng dụng. Nếu preflight hoặc migration lỗi, dừng đúng phần PostgreSQL; không reset/downgrade.

## 4. Chạy backend và Expo Go trên database TEST

Terminal backend — chỉ bật hai tính năng sau khi schema TEST 0003 được xác minh:

```powershell
cd D:\DACN2\backend
$env:AI_ENABLED='false'
$env:FLASHCARDS_AI_ENABLED='false'
$env:FLASHCARDS_ENABLED='true'
$env:STUDY_PLANS_ENABLED='true'
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000
```

Server dùng URL trong `.env.test`, JWT key và storage test riêng. Nếu thiếu test URL hoặc migration, server từ chối chạy; không thay bằng URL production. Dữ liệu test được giữ để xem xét.

Terminal frontend mới — thay `<IP_WIFI_CUA_MAY_TINH>` bằng IPv4 Wi-Fi của máy tính, lấy từ `ipconfig`:

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://<IP_WIFI_CUA_MAY_TINH>:18000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:18000'
npx.cmd expo start --clear --port 8081
```

Nhấn `w` để mở Expo Web ở `http://localhost:8081`; dùng Expo Go tương thích SDK 58 quét QR trên điện thoại cùng Wi-Fi. Nếu Windows hỏi firewall, cho phép Python trên mạng Private để điện thoại kết nối. Không dùng localhost cho URL trên điện thoại. Không thay PATH hay biến môi trường Windows lâu dài.

Với AI tắt: kiểm tra auth, môn học, PDF, Quiz thủ công, lịch sử/thống kê, Flashcard thủ công, lộ trình. Các nút AI phải báo chưa sẵn sàng; không có câu trả lời giả.

Lệnh backend cấu hình ứng dụng thông thường, nếu chỉ cần tham khảo (không chạy migration):

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Lệnh này dùng `backend/.env`, không phải test branch. Không dùng để thử migration hay để chạy test ghi dữ liệu. Giữ Flashcard/Lộ trình tắt nếu database ứng dụng vẫn revision 0001. Khi đổi cổng backend, đặt lại URL frontend tương ứng rồi khởi động lại Metro.

## 5. Checklist demo đầy đủ và Gemini thật

Luồng cần kiểm tra trên branch TEST, bằng tài khoản test:

1. Đăng ký → đăng xuất → đăng nhập → mở lại ứng dụng → sửa tên ở Tài khoản.
2. Tạo môn → sửa tên → upload PDF tiếng Việt 2–5 trang có lớp text, nhỏ hơn 20 MB.
3. Mở file PDF, đối chiếu nội dung/trang; upload lại cùng file không tạo bản mới.
4. **Sau khi có chấp thuận mới về số lần gọi Gemini**, bật AI chỉ trong process backend test, giữ provider Gemini/chat model `gemini-3.5-flash-lite`, embedding `gemini-embedding-001`, 768 chiều. Không thay file `.env` để bật lâu dài. Dùng một tài liệu ngắn; indexing có thể phát sinh nhiều lời gọi nên cần thống nhất ngân sách trước.
5. Chuẩn bị PDF cho AI → hỏi một câu có đáp án trong PDF → đối chiếu citation và trang; hỏi thêm một nội dung ngoài PDF chỉ khi ngân sách cho phép để kiểm tra phản hồi thiếu căn cứ. Không coi việc kết nối API thành công là chất lượng RAG đã đạt.
6. Vào chi tiết PDF → Tóm tắt bằng AI → toàn bộ/khoảng trang → chuẩn bị phạm vi → xem số lần gọi tối đa → chỉ xác nhận khi nằm trong ngân sách. Kiểm tra nội dung và nguồn; dừng khi quota/timeout, không retry liên tục.
7. Tạo Quiz bằng AI → chọn 5 câu cho lần đầu → xem/sửa/bỏ câu → lưu → làm bài → nộp → xem số đúng/sai/bỏ trống → luyện lại câu sai → xem lịch sử/thống kê theo môn. Kiểm tra kết quả cũ sau khi lưu phiên bản đề mới.
8. Sau migration TEST: tạo bộ Flashcard/thẻ thủ công → lật → Quên/Khó/Nhớ/Dễ → lịch sử/ngày ôn; tạo plan theo múi giờ → lịch tuần/tháng → hoàn thành nhiệm vụ → kiểm tra ngân sách và tiến độ.
9. Đăng nhập tài khoản B: không đọc/sửa/xóa tài liệu, Quiz, kết quả, summary, Flashcard hoặc plan của A. Khi xóa tài liệu/môn còn lịch sử phải nhận từ chối rõ ràng, không mất dữ liệu.
10. Trên điện thoại: thử loading, mất Wi-Fi, đóng/mở lại, chọn/mở PDF và refresh phiên. Ghi nhận thiết bị/phiên bản Expo Go và kết quả; hiện các mục này vẫn **NOT TESTED**.

Trong lượt hoàn thiện ngày 01/12 không gọi AI thật. Hai lời gọi smoke cũ đã dùng hết; cần chấp thuận phạm vi mới trước demo PDF thật. Chưa áp dụng Flashcard/planner trên production. Xem [báo cáo kết quả](STUDYAI_COMPLETION_2026_12_01.md) để biết các giới hạn còn lại.
