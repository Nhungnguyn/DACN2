# StudyAI — hoàn thiện và kiểm chứng lại Giai đoạn 5

Ngày 30/11/2026. **Đánh giá hiện tại: PARTIAL.** Code đã được bổ sung và các kiểm tra cục bộ đạt; chưa thể kết luận toàn bộ luồng tích hợp đạt theo yêu cầu mới vì chưa có database/branch test riêng và chưa có thiết bị Expo Go.

## 1. Kiểm tra source và tái sử dụng

- Giữ nguyên Authentication Giai đoạn 4. User hiện tại được xác định qua `Depends(get_current_user)`, JWT Bearer và bảng `users`; frontend dùng `AuthProvider`/`runAuthenticated` sẵn có.
- CRUD môn học, upload PDF, metadata, chunks, download có bảo vệ và các màn hình gọi API thật đã có. Không viết lại các phần này và không thay dữ liệu mẫu vào màn hình chính.
- Đọc model và migration để xác nhận: subject thuộc user; document có FK composite `(subject_id,user_id)` và RESTRICT; chunks có FK composite `(document_id,user_id)` và CASCADE. Document status chỉ dùng các giá trị schema cho phép.
- Giữ nguyên 10 bảng nghiệp vụ và migration `20261127_0001`; không chạy migration, downgrade, reset hoặc thay vector dimension.

SHA-256 của migration không thay đổi:

```text
ecc0200924e708d998cecf28697c2c97809344d209cafe147b91239985c245aa
```

## 2. Chức năng hiện có và phần vừa hoàn thiện

### Backend môn học/PDF

- CRUD theo tài khoản; tên/mô tả/màu được validate. Môn/tài liệu không thuộc người dùng trả 404 để tránh lộ sự tồn tại, JWT sai/thiếu trả 401; xung đột quan hệ dữ liệu trả 409. Validation FastAPI dùng 422, không cố đổi thành 400.
- Chặn xóa môn còn tài liệu, chặn xóa tài liệu có hội thoại/quiz để giữ lịch sử.
- Upload đọc bytes, giới hạn request/file/trang, kiểm tra cấu trúc PDF, tên lưu theo UUID, không dùng đường dẫn client và không lưu BLOB vào DB.
- Storage cấu hình được, đường dẫn tương đối neo vào thư mục backend, không vào working directory tùy ý.
- **Mới:** từ chối cả symlink ở đường dẫn file/thư mục con, kể cả symlink vẫn nằm trong storage; tránh truy cập nhầm vùng của user khác.
- **Mới:** lỗi dọn file staging được ghi nhận mà không che mất lỗi upload ban đầu.
- pypdf trích text theo trang, chia đoạn có overlap, giữ nguồn trang. PDF scan/không chữ có thông báo OCR, không tạo nội dung giả; chưa AI, embeddings hoặc tìm kiếm vector.

### Frontend

- Giữ theme, màn hình và API client/Auth hiện có; danh sách, tìm kiếm, thêm/sửa, trạng thái trống/lỗi/loading và xác nhận xóa tiếp tục được dùng.
- **Mới:** nút **Mở PDF** và **Tải PDF** trên web, lấy bytes qua API Bearer rồi dùng blob URL; không đặt token trong query string/public URL.
- **Mới:** trên native, nút **Mở / chia sẻ PDF** tải qua API, lưu cache riêng của ứng dụng và mở action sheet để chọn app đọc/lưu PDF. Dùng `expo-file-system` và `expo-sharing` cài theo SDK 58. Không tạo native folder hoặc yêu cầu dịch vụ trả phí.
- **Mới:** binary download và multipart dùng API client hiện có; xử lý 401 để tự gia hạn phiên, thông báo timeout bao trùm cả lúc đọc response body. Phản hồi HTML không bị nhận nhầm thành PDF.
- **Mới:** thông báo thành công sau thêm/sửa môn học.
- TypeScript, lint và export web đạt. Native mở/share file và vòng đời cache vẫn cần kiểm tra trên thiết bị thật.

## 3. Quy định database test mới

Các báo cáo trước dùng ghi/rollback trên database đang cấu hình. **Kết quả cũ không thay thế kiểm thử theo quy định mới chỉ ghi trên database test/branch riêng.** Trong đợt này không thực hiện thao tác ghi trên production, kể cả dạng rollback.

Đã bổ sung lớp bảo vệ:

- Chỉ đọc `TEST_DATABASE_URL` và `TEST_DATABASE_CONFIRMED=true` từ môi trường test hoặc `backend/.env.test`.
- Không dùng `DATABASE_URL` làm fallback. Target giống database ứng dụng bị chặn, kể cả đổi role/password hoặc URL pooled/direct.
- Pytest integration thiếu cấu hình thì skip với `NOT TESTED`. Browser E2E/restart checker dừng trước khi mở kết nối ghi.
- `.env.test` đã tạo với giá trị trống, chưa có thông tin kết nối giả; `.env` đang hoạt động được giữ nguyên. Hai file đều bị Git ignore.
- Có `scripts/check_test_database.py` kiểm tra target và schema chỉ đọc; không tự tạo Neon branch hoặc mua dịch vụ.

Hướng dẫn cho người chưa biết tạo branch: [TEST_DATABASE_SETUP.md](TEST_DATABASE_SETUP.md).

## 4. Kết quả kiểm thử thực tế trong đợt này

| Kiểm tra | Kết quả |
|---|---|
| `pytest -q -W error`, bật cờ integration nhưng chưa có DB test | **39 passed, 12 skipped**; integration bị skip an toàn vì thiếu database test |
| Kiểm thử pypdf với PDF chữ thật sinh trong test | **PASS**: lấy text và số trang đúng |
| PDF trắng/không chữ, PDF lỗi | **PASS**: không tạo chữ giả, từ chối cấu trúc hỏng |
| File storage qua hai tiến trình Python độc lập và cwd khác nhau | **PASS**: cùng SHA-256; đây là unit kiểm tra filesystem |
| Chặn test target thiếu/sai, trùng production kể cả pooled/direct | **PASS** |
| `npm.cmd run test:api` | **5 passed**, HTTP fixture server cục bộ, không Neon |
| API client gửi Bearer, đọc bytes, giữ lỗi 401, timeout body, multipart boundary | **PASS** |
| `npm.cmd run lint` | **PASS** |
| `npx.cmd tsc --noEmit` | **PASS** |
| `npx.cmd expo export --platform web --output-dir dist-phase5` | **PASS** |
| `npx.cmd expo export --platform android --output-dir dist-phase5-android` | **PASS**: tạo bundle Android; chưa chạy trên thiết bị |
| Python compileall / pip check | **PASS** / No broken requirements found |
| CRUD/upload/quyền A/B trên database test riêng | **NOT TESTED**: chưa có TEST_DATABASE_URL |
| File/metadata qua restart backend HTTP thật | **NOT TESTED**: checker đã chuẩn bị nhưng bị chặn an toàn vì thiếu DB test |
| Chrome E2E đầy đủ trên database test riêng | **NOT TESTED**: không chạy với production |
| Expo Go Android/iOS | **NOT TESTED**: ADB không có thiết bị kết nối |

Unit test và HTTP fixture không được trình bày thành kết quả PostgreSQL hay thiết bị thật. Các kết quả PASS cũ trên Chrome/Neon trong báo cáo lịch sử được giữ nguyên như lịch sử, không tính vào đánh giá mới.

## 5. Lưu file sau restart

Storage mặc định `D:\DACN2\backend\storage` không bị dọn khi restart; thư mục được xác định độc lập với cwd. Unit test đã kiểm tra file qua hai tiến trình mới. Tuy nhiên, việc kiểm tra đồng thời metadata DB và HTTP download qua restart phải dùng DB test riêng.

Đã có lệnh chuẩn bị:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_pdf_restart.py
```

Khi cấu hình test đã xác nhận, checker sẽ khởi động backend test, đăng ký tài khoản test, tạo môn, upload/commit PDF, dừng tiến trình, chạy tiến trình mới, đăng nhập lại và so SHA-256 file tải về. Nó giữ record/file test để xem xét, không tự xóa dữ liệu. Hiện trả `NOT TESTED`, không ghi dữ liệu nào.

## 6. API đang có

Tất cả endpoint nghiệp vụ cần Bearer access token:

| Method | Endpoint | Chức năng |
|---|---|---|
| GET / POST | `/subjects` | Danh sách / tạo môn |
| GET / PATCH / DELETE | `/subjects/{id}` | Chi tiết / sửa / xóa môn rỗng |
| GET / POST | `/subjects/{id}/documents` | Danh sách PDF theo môn / upload trường multipart `file` |
| GET | `/documents` | Danh sách PDF của user, lọc subject tùy chọn |
| GET / DELETE | `/documents/{id}` | Metadata / xóa tài liệu có xác nhận ở UI |
| GET | `/documents/{id}/file` | Tải bytes PDF có kiểm tra quyền |
| GET | `/documents/{id}/chunks` | Các đoạn text và nguồn trang |
| GET | `/library/overview` | Số liệu tài khoản và tài liệu mới thêm |

Không thêm endpoint public cho storage. 413: quá dung lượng; 415: bytes không phải PDF; 422: PDF hỏng/mã hóa/quá trang hoặc input sai; 503: lưu trữ/DB không sẵn sàng.

## 7. File tạo/chỉnh sửa trong đợt này

**Backend runtime:** chỉnh `app/api/documents.py`, `app/services/storage.py`.

**Backend kiểm thử:** thêm `testing/__init__.py`, `testing/database.py`, `testing/pdf_fixture.py`, `scripts/check_test_database.py`, `scripts/persistence_test_server.py`, `scripts/check_pdf_restart.py`, `scripts/run_test_backend.py`, `tests/test_testing_safety.py`, `tests/test_pdf_local.py`, `.env.test.example`; chỉnh fixture `tests/test_neon_auth_integration.py` và `scripts/browser_test_server.py`. `.env.test` cục bộ được tạo trống và không commit.

**Frontend:** thêm `src/services/pdfAccess.ts`, `tests/api-client.test.mjs`; chỉnh `src/services/api.ts`, `src/services/library.ts`, các screen DocumentDetail/Subjects/SubjectDetail, `package.json`, `package-lock.json`, `app.json`, `.gitignore` và chặn preflight ở `scripts/browser-library-test.mjs`.

**Tài liệu:** `.gitignore`, `README.md`, `docs/TEST_DATABASE_SETUP.md`, báo cáo này và liên kết cập nhật ở tài liệu Giai đoạn 5.

Không sửa migration, model schema, Authentication runtime, không commit/push, không tạo branch/dịch vụ cloud hoặc thay cấu hình hệ thống Windows.

## 8. Hướng dẫn chạy và kiểm tra thủ công

Sau khi có database test và preflight đạt, chạy backend test riêng:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000
```

Frontend:

```powershell
cd D:\DACN2\mobile-rn
npx.cmd expo start --clear
```

Điện thoại và máy tính cùng Wi-Fi. `EXPO_PUBLIC_API_URL` trong frontend `.env` phải là IPv4 LAN hiện tại của máy tính, không phải localhost. Web dùng `EXPO_PUBLIC_WEB_API_URL` cùng hostname với trang và Origin được backend cho phép. Không đưa DATABASE_URL/JWT secret vào frontend.

Quét QR bằng Expo Go tương thích SDK 58. Đăng nhập → tạo/sửa môn → chọn PDF → upload → mở tài liệu → Mở/chia sẻ hoặc tải PDF → logout/login lại → mở lại tài liệu. Các thao tác thử có ghi dữ liệu chỉ thực hiện khi backend được cấu hình tới DB test, không dùng tài khoản/dữ liệu thử trên production.

Thiết lập URL API cho terminal Expo tới cổng test 18000 theo [TEST_DATABASE_SETUP.md](TEST_DATABASE_SETUP.md), không thay DATABASE_URL để vượt safety guard. Server manual test có khóa ký JWT và storage riêng, giữ file qua restart và không tự xóa record test.

## 9. Lỗi/giới hạn và điều kiện chuyển sang PASS

- Thiếu DB test riêng: cần hoàn thành [hướng dẫn Neon branch test](TEST_DATABASE_SETUP.md), rồi chạy lại integration và restart checker.
- Chưa kiểm chứng thao tác mở PDF trong Chrome thật trên branch test và native sharing: **NOT TESTED**. Build web và HTTP transport đã đạt, không suy diễn thành kết quả UI đầu cuối.
- Không có trình render PDF native tích hợp trong app; dùng action sheet để mở ứng dụng đọc PDF. Bản cache có thể tồn tại trong sandbox/cache thiết bị; không tự xóa ngay khi app đọc file ngoài vẫn cần URI.
- Node hiện tại là 25.9.0, ngoài dải engine package Expo/RN khai báo; lint/typecheck/build vẫn đạt. npm báo 3 moderate vulnerabilities; không chạy audit fix --force ngoài phạm vi.
- Chưa OCR, embeddings, AI hoặc RAG.
- Hosting dùng đĩa tạm sẽ không giữ được file qua redeploy. Khi triển khai như vậy, đề xuất storage adapter dùng object storage ngoài (S3-compatible), giữ object key trong `storage_path`, chỉ proxy hoặc cấp URL ngắn hạn sau khi kiểm tra quyền. Chưa chọn nhà cung cấp, mua dịch vụ hay triển khai storage cloud; cấu trúc hiện tại vẫn là local phát triển.

Chuyển sang **PASS** sau khi các bài ghi dữ liệu chạy trên target test đã xác nhận, kiểm tra file/metadata sau restart backend thật, hoàn tất luồng đăng nhập–môn–PDF–logout/login và kiểm tra thủ công Expo Go hoặc ghi rõ ngoại lệ được chấp nhận.
