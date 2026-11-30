# Kế hoạch triển khai

## Cập nhật kiến trúc hiện tại — 27/11/2026

Theo yêu cầu mới nhất, đồ án chuyển sang React Native + Expo + TypeScript, FastAPI và Neon PostgreSQL/pgvector, **không dùng Firebase**. Các mô tả Firebase/Flutter bên dưới là kế hoạch lịch sử, không áp dụng cho bản hiện tại.

Giai đoạn 4: Auth Argon2/JWT, refresh rotation, SecureStore và cookie HttpOnly. Giai đoạn 5: CRUD môn học theo tài khoản, upload/lưu PDF, pypdf/chunks, UI API thật. Schema hiện tại và migration `20261127_0001` giữ nguyên. Xem `PHASE_5_GUIDE.md` và `PHASE_5_REPORT.md` để biết phạm vi và kết quả hiện tại. Chưa triển khai embedding hoặc AI.

## Nguyên tắc

- Giai đoạn 1 đã kiểm tra xong. Người dùng đã yêu cầu tiếp tục Giai đoạn 2; chưa triển khai Giai đoạn 3.
- Giữ nguyên Flutter SDK và source hiện có. Ứng dụng mới chạy qua `mobile/lib/main_study.dart`; ứng dụng mẫu `main.dart` vẫn chạy được.
- Không đổi PATH, biến môi trường người dùng, cấu hình Windows hoặc tải lại SDK.
- Không đặt khóa AI trong Flutter. Không tạo danh sách UC01–UC13 khi chưa có đặc tả chính thức.
- Dữ liệu mẫu ở giai đoạn sau phải được ghi rõ là mẫu; không dùng làm bằng chứng kiểm thử dịch vụ thật.

## Các giai đoạn

| Giai đoạn | Phạm vi | Điều kiện kiểm tra |
|---|---|---|
| 1 | Kiểm kê môi trường; cấu trúc mobile/backend/docs/diagrams; FastAPI `/health`; khung Flutter Material 3; hướng dẫn chạy | Backend trả HTTP 200 đúng JSON; kiểm thử backend; Flutter analyze/test; build web |
| 2 | Thiết kế màn hình, điều hướng chi tiết; trạng thái loading/empty/error; dữ liệu mẫu được đánh dấu | Luồng UI kiểm tra trên kích thước điện thoại và desktop; chưa giả lập Firebase thành tích hợp thật |
| 3 | Firebase Authentication, Firestore, quản lý phiên, xác minh ID token ở backend | Kiểm tra đăng nhập/đăng xuất, token sai/hết hạn, phân quyền giữa hai người dùng |
| 4 | CRUD môn học; tải/lưu/xem PDF với Storage | Kiểm tra loại file, giới hạn kích thước, quyền sở hữu, lỗi tải và đọc |
| 5 | Trích xuất PDF, chia đoạn, lưu trạng thái xử lý | PDF văn bản, PDF scan không có chữ, tài liệu lỗi và giới hạn tài nguyên |
| 6 | AI tóm tắt | Kiểm tra kết quả theo tài liệu, timeout, lỗi nhà cung cấp, chi phí và giới hạn yêu cầu |
| 7 | Hỏi đáp theo tài liệu, truy xuất đoạn và dẫn nguồn | Kiểm tra câu hỏi ngoài tài liệu, cách ly dữ liệu người dùng, ngữ cảnh dài |
| 8 | Quiz, chấm điểm, lịch sử | Kiểm tra cấu trúc câu hỏi, đáp án, tính điểm ở backend, quyền đọc kết quả |
| 9 | Kiểm thử toàn luồng, tối ưu, demo và báo cáo | Kịch bản demo có thể lặp lại, hướng dẫn cài đặt và giới hạn đã biết |

## Trạng thái Giai đoạn 3

Khung Flutter Authentication/Firestore, backend Firebase Admin và Firestore rules đã được chuẩn bị. Giai đoạn này chưa hoàn tất kết quả thực tế vì chưa có Firebase project/config thật. Xem `docs/FIREBASE_PHASE_3_SETUP.md` và `docs/PHASE_3_REPORT.md`.

## Công việc Giai đoạn 1

1. Kiểm kê source, SDK Flutter, Python, Git và dung lượng đĩa.
2. Ghi yêu cầu đã xác định và các quyết định cần làm rõ trong `REQUIREMENTS.md`.
3. Tạo FastAPI theo `app/core`, `app/api`, `app/schemas`, `tests`; venv ở ổ D.
4. Thêm entrypoint Flutter mới, theme và khung điều hướng responsive; giữ code cũ.
5. Viết tài liệu API, kiến trúc và hướng dẫn chạy; chuẩn bị cấu hình VS Code riêng cho đồ án.
6. Chạy kiểm tra thực tế, ghi kết quả và các mục chưa xác minh trong `PHASE_1_REPORT.md`.

## Công việc Giai đoạn 2

1. Giữ nguyên ứng dụng đếm và khung Giai đoạn 1; `main_study.dart` chuyển sang `StudyDemoApp`.
2. Bổ sung model và `DemoRepository` riêng, lưu trong RAM, không gọi backend/Firebase/AI.
3. Xây dựng splash, biểu mẫu auth minh họa, trang chủ, danh sách/chi tiết môn học, thư viện, luồng tải mẫu, đọc văn bản mẫu, tóm tắt, chat, quiz, lịch sử và hồ sơ.
4. Gắn nhãn mẫu toàn cục; không báo upload thật, tạo tài khoản thật hoặc trả lời AI thật.
5. Kiểm tra điều hướng, validation, cách ly chat theo tài liệu, tính điểm, reset phiên và màn hình nhỏ/chữ lớn.
6. Cập nhật hướng dẫn demo và báo cáo kết quả thật trong `PHASE_2_REPORT.md`.

## Trạng thái Giai đoạn 2

Giai đoạn 2 đã có mã nguồn và kiểm thử widget/repository trong workspace. Lịch sử và quiz là dữ liệu trong RAM; tài khoản, PDF, backend và AI vẫn chưa tích hợp.

## Ranh giới sau Giai đoạn 1 và 2

Chưa có Firebase, API AI, tải PDF, tài khoản thật hay dữ liệu học tập thật. `/health` chỉ xác nhận tiến trình backend hoạt động, không kiểm tra Firebase hoặc AI. Nội dung Giai đoạn 2 là mẫu cho UI. Chưa tự triển khai Giai đoạn 3.
