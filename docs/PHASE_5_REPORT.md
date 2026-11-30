# Báo cáo Giai đoạn 5 — StudyAI

> **Cập nhật 30/11/2026: PARTIAL theo yêu cầu test mới.** Báo cáo dưới đây là lịch sử lượt triển khai trước. Kết quả kiểm chứng hiện tại, phần mở PDF và yêu cầu database test riêng ở [PHASE_5_VERIFICATION_2026_11_30.md](PHASE_5_VERIFICATION_2026_11_30.md). Không dùng kết quả ghi/rollback trên database ứng dụng trước đây để thay thế test branch riêng.

Ngày: 27/11/2026. Kiến trúc hiện tại: React Native + Expo SDK 58 + TypeScript, FastAPI, SQLAlchemy/Alembic, Neon PostgreSQL/pgvector. Không sử dụng Firebase. Chỉ triển khai Authentication còn thiếu và quản lý môn học/PDF; chưa tích hợp AI.

## 1. Kiểm tra đầu vào và Authentication

- Đọc code `mobile-rn`, backend, model và migration đang triển khai; có 10 bảng nghiệp vụ. Schema đã hỗ trợ chức năng yêu cầu, không cần migration mới.
- Authentication đã có Argon2id, JWT access, refresh token ngẫu nhiên chỉ lưu SHA-256 trong bảng `refresh_tokens`, rotation với row lock, logout, `/auth/me`, SecureStore native và cookie HttpOnly trên web.
- Bộ kiểm thử ban đầu: 9 backend tests đạt; sau đó các test tích hợp xác nhận trực tiếp trên Neon việc tạo user trong transaction, hash mật khẩu, email CITEXT khác hoa/thường, login sai/đúng, refresh/thu hồi, access hết hạn và route bảo vệ.
- Bổ sung frontend `runAuthenticated`: refresh access khi nhận 401, gom yêu cầu refresh đồng thời, chỉ thử lại nghiệp vụ một lần. Giữ phiên khi logout lỗi mạng để có thể thử lại, không thông báo thu hồi thành công giả.
- Chrome E2E đã thực hiện đăng ký thật qua UI, tới trang chủ được bảo vệ, tự gia hạn access token test 3 giây, khôi phục phiên qua cookie khi reload và đăng xuất về trang đăng nhập. TTL thật và khóa JWT trong `.env` không bị đổi cho bài test.
- Thiết bị `emulator-5554` hiện offline. Chưa xác nhận trực tiếp SecureStore/DocumentPicker trên Expo Go/điện thoại trong đợt này.

## 2. Chức năng đã triển khai

### Backend

- CRUD môn học theo user ID từ access token; validation tên/mô tả/màu; tên trùng trong cùng tài khoản trả 409; không thuộc tài khoản trả 404.
- Danh sách có phân trang, đếm tài liệu theo môn; trang chủ có số môn, số tài liệu và số đã trích xuất từ DB thật.
- Upload multipart PDF vào môn thuộc tài khoản; đọc bytes thực tế, giới hạn file/body/trang và kiểm tra cấu trúc bằng pypdf. Không tin tên/MIME phía client.
- File lưu riêng dưới storage với tên `<user UUID hex>/<document UUID hex>.pdf`; không ghi đè file có sẵn, không đưa nội dung nhị phân vào PostgreSQL, không public static storage.
- Metadata, trạng thái và chunks ghi trong cùng transaction. File sai/hỏng/mã hóa/quá giới hạn bị từ chối. File PDF không có chữ vẫn được giữ, đánh dấu `failed` kèm thông báo cần OCR; không tạo chữ giả.
- Trích xuất trong tiến trình con có timeout và giới hạn parser; chuẩn bị chunks theo trang, 1200 ký tự/đoạn, chồng lấp 150 ký tự, số thứ tự từ 0. `embedding` để NULL, không thay vector dimension/index.
- Có metadata, danh sách, download có xác thực và API đọc chunks theo chủ sở hữu.
- Chặn xóa môn còn tài liệu. Chặn xóa tài liệu đang có quiz/hội thoại, bảo toàn lịch sử. Xóa tài liệu thông thường dùng FK cascade để xóa chunks đúng tài liệu, không sửa/xóa dữ liệu tài khoản khác.
- File staging được dọn khi upload thất bại; lỗi commit thông thường rollback cả metadata/chunks và dọn file. Nếu mất xác nhận commit, ưu tiên giữ file và đối soát thay vì xóa mù.
- Xóa file dùng vùng cách ly trước commit và phục hồi khi rollback; có công cụ đối soát storage chỉ đọc.

### Frontend

- Trang chủ, danh sách môn, thêm/sửa môn, chi tiết môn, thư viện và chi tiết tài liệu dùng FastAPI thật; không còn nhập dữ liệu `sample` trong các màn hình đang dùng.
- Expo DocumentPicker chọn PDF, hỗ trợ hủy; kiểm tra dung lượng sớm, multipart upload trên web/native, loading trong khi xử lý và thông báo kết quả/lỗi.
- Nội dung trích xuất có số trang và phân trang chunks; không trình bày thành nội dung AI.
- Có trạng thái loading/error/empty, thử lại, tìm kiếm trên bản ghi đã tải, Tải thêm và xác nhận xóa dùng Modal hoạt động cả web/native.
- Không hardcode localhost trong mã màn hình. Cấu hình LAN cho điện thoại và hostname web riêng nằm trong `.env` frontend đã ignore; không có DB password/JWT secret trong đó.
- Source màn hình mẫu trước thay đổi được giữ ở `backups/phase5-ui-original`; các file dữ liệu mẫu cũ, Flutter và SDK vẫn được giữ nguyên.

## 3. Đối chiếu schema

| Bảng | Cột dùng và ràng buộc chính |
|---|---|
| `subjects` | id UUID, user_id, name VARCHAR(120), description TEXT nullable, color VARCHAR(32) nullable, created_at/updated_at; unique `(user_id,name)` và `(id,user_id)`; tên không rỗng |
| `documents` | id, subject_id, user_id, title VARCHAR(255), storage_path TEXT, mime_type VARCHAR(100), size_bytes > 0, page_count NULL hoặc > 0, status trong uploaded/processing/ready/failed, processing_error nullable, timestamps |
| `document_chunks` | id, document_id, user_id, chunk_index >= 0, text, page_start > 0, page_end >= page_start, embedding vector nullable, created_at; unique `(document_id,chunk_index)` |

FK `documents(subject_id,user_id)` → `subjects(id,user_id)` có RESTRICT, đảm bảo môn và tài liệu cùng chủ. FK `document_chunks(document_id,user_id)` → `documents(id,user_id)` có CASCADE, đảm bảo chunk cùng chủ tài liệu. Mọi API vẫn kiểm tra quyền ở tầng ứng dụng; không chỉ dựa vào FK.

Revision DB sau kiểm tra: **20261127_0001**. SHA-256 migration trước và sau giống nhau:

```text
ecc0200924e708d998cecf28697c2c97809344d209cafe147b91239985c245aa
```

Không chạy DDL, migration, reset hoặc downgrade. Không xóa dữ liệu hiện có để làm test.

## 4. API mới

| Method | Endpoint |
|---|---|
| GET, POST | `/subjects` |
| GET, PATCH, DELETE | `/subjects/{id}` |
| GET, POST (multipart `file`) | `/subjects/{id}/documents` |
| GET | `/documents` (lọc `subject_id` tùy chọn) |
| GET, DELETE | `/documents/{id}` |
| GET | `/documents/{id}/file` |
| GET | `/documents/{id}/chunks` |
| GET | `/library/overview` |

Tất cả yêu cầu Bearer token. Hợp đồng, lỗi và phân trang chi tiết trong [PHASE_5_GUIDE.md](PHASE_5_GUIDE.md).

## 5. Kết quả kiểm thử thực tế

| Kiểm tra | Kết quả |
|---|---|
| `STUDYAI_RUN_NEON_AUTH=1` + `python -m pytest -q -W error` | **26 passed**, không warning |
| `python -m pip check` | No broken requirements found |
| `python scripts/smoke_health.py` | Uvicorn thật, HTTP 200 |
| `npm.cmd run lint` | Thành công |
| `npx.cmd tsc --noEmit` | Thành công |
| `npx.cmd expo export --platform web --output-dir dist-phase5` | Thành công |
| Chrome E2E với backend và Neon thật, transaction rollback | Đăng ký → refresh token hết hạn → tạo môn → chọn PDF thật bằng picker web → upload/trích xuất → đọc văn bản → xóa có xác nhận → reload phục hồi phiên → logout: **đạt** |
| Layout Chrome 390×844 | Không tràn ngang; đã xem ảnh desktop và mobile |
| Đối soát storage thật | 0 metadata thiếu file, 0 file không khớp metadata, 0 staging cần rà soát |
| Tài khoản browser test còn trên DB sau kết thúc | **0**, xác nhận rollback |
| Expo Go trên Android/iOS | **Chưa kiểm chứng**, emulator offline |

Lượt Chrome cuối chạy trên mã hoàn thiện và đạt toàn bộ luồng. Ảnh kiểm thử lưu tại:

- [Trang chủ desktop](../backend/.test-artifacts/browser-daba8253-7725-49d1-8a44-b8f62758a3e8/home-desktop.png)
- [Môn học sau upload](../backend/.test-artifacts/browser-daba8253-7725-49d1-8a44-b8f62758a3e8/subject-upload.png)
- [Đọc nội dung trên màn hình 390 px](../backend/.test-artifacts/browser-daba8253-7725-49d1-8a44-b8f62758a3e8/document-mobile.png)

Các ảnh là dữ liệu test thực sự qua luồng API, không phải dữ liệu học tập của người dùng. Thư mục artifacts không đưa vào Git. Rà source đang hoạt động không thấy Firebase, AsyncStorage hoặc localStorage. `git diff --check` còn ghi nhận một dòng whitespace có sẵn ở `.vscode/launch.json`; giữ nguyên file ngoài phạm vi Giai đoạn 5.

Test backend bao gồm CRUD, dữ liệu xuất hiện trong Neon trong transaction thật, quyền giữa hai tài khoản, chống tên file traversal, MIME giả, file trống/hỏng/quá dung lượng/mã hóa/quá trang, PDF text và PDF không chữ, chunks không vector, FK an toàn, rollback khi ghi file/commit lỗi, xác thực bắt buộc và CORS cho PATCH/DELETE.

Unit test dùng mô phỏng được phân biệt với integration test. Integration tests và browser E2E sử dụng PostgreSQL thật nhưng transaction ngoài được rollback. File PDF test được tạo có nội dung chữ thật; pypdf đọc thật, không mock kết quả extraction. Server test serialize các request DB do dùng chung transaction; đây không phải bài kiểm tra tải/concurrency production.

## 6. File tạo/chỉnh sửa trong đợt này

### Backend

- Mới: `app/api/subjects.py`, `app/api/documents.py`, `app/core/upload_limit.py`, `app/schemas/library.py`, `app/services/library.py`, `app/services/storage.py`, `app/services/pdf_processing.py`.
- Chỉnh: `app/core/config.py`, `app/main.py`, `app/api/router.py`, `requirements.txt`, `requirements-lock.txt`, `.env.example`, `README.md`.
- Mới: `scripts/check_storage.py`, `scripts/browser_test_server.py`, `tests/test_library_contract.py`, `tests/test_pdf_processing.py`, `tests/test_neon_library.py`.
- `tests/test_neon_auth_integration.py` được giữ từ đợt kiểm tra Authentication trước và dùng tiếp cho fixture rollback.

### React Native

- Mới: `src/services/library.ts`; `src/features/library/hooks/useRemote.ts`; `components/LibraryUI.tsx`, `components/SubjectForm.tsx`; các screen Home, Subjects, SubjectDetail, Documents, DocumentDetail trong `src/features/library/screens`.
- Mới: `src/app/subjects/[id].tsx`, `src/app/documents/[id].tsx`, `scripts/browser-library-test.mjs`, cấu hình `.env` cục bộ không commit.
- Chỉnh: `src/services/api.ts`, `src/auth/AuthContext.tsx`, `src/app/_layout.tsx`, các route `(tabs)/index.tsx`, `(tabs)/subjects.tsx`, `(tabs)/documents.tsx`, `src/components/PrimaryButton.tsx`, `package.json`, `package-lock.json`, `.gitignore`, `.env.example`.
- Dependency mới: `expo-document-picker`, cài qua `npx expo install` theo SDK 58.

### Tài liệu/gốc

- `.gitignore`, `README.md`, `docs/API.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/PHASE_5_GUIDE.md`, `docs/PHASE_5_REPORT.md`.
- Không commit/push, không sửa Flutter, không thay biến môi trường Windows hoặc cài Node hệ thống.

## 7. Chưa hoàn thành / giới hạn

- Chưa kiểm chứng trên Expo Go thiết bị thật do Android offline; không suy diễn từ Chrome là native đã đạt.
- Chưa OCR, xem PDF bằng renderer native, embeddings, AI hoặc truy xuất RAG. UI hiện hiển thị văn bản trích xuất; endpoint download PDF đã có và được kiểm thử.
- Chưa có hàng đợi xử lý nền, lưu trữ cloud/backup file, tải có resume hay bài kiểm tra tải. Storage hiện chỉ phù hợp phát triển một máy.
- Các rủi ro crash giữa filesystem và DB được mô tả, có staging/quarantine và đối soát; không coi hai hệ thống có atomic transaction.
- Node 25.9.0 đang có cảnh báo không thuộc dải engine hỗ trợ của React Native; lệnh lint/typecheck/export vẫn đạt. npm audit báo 3 moderate; chưa chạy fix --force hoặc thay major dependency ngoài phạm vi.

Hướng dẫn chạy backend, Expo Go, Chrome, cấu hình LAN và kịch bản kiểm tra nằm trong [PHASE_5_GUIDE.md](PHASE_5_GUIDE.md).
