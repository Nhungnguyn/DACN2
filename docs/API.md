# Hợp đồng API — StudyAI

Backend hiện cung cấp health check, authentication, môn học, thư viện PDF và AI Chat. Các endpoint nghiệp vụ yêu cầu access token Bearer, trừ khi ghi chú khác.

Base URL trên cùng máy: `http://127.0.0.1:8000`. Với Expo Go trên điện thoại thật, dùng IPv4 Wi-Fi của máy chạy backend, ví dụ `http://192.168.1.17:8000`; không dùng `localhost` trên điện thoại.

## Health

- `GET /health`: liveness, không cần token.
- `GET /health/db`: kiểm tra kết nối database, không trả thông tin kết nối.

## Authentication

- `POST /auth/register`: đăng ký tài khoản.
- `POST /auth/login`: đăng nhập.
- `POST /auth/refresh`: xoay refresh token.
- `POST /auth/logout`: thu hồi refresh token.
- `GET /auth/me`: hồ sơ người dùng hiện tại.

## Môn học

- `GET /subjects`, `POST /subjects`.
- `GET /subjects/{subject_id}`, `PATCH /subjects/{subject_id}`, `DELETE /subjects/{subject_id}`.

## Tài liệu PDF

- `GET /library/overview`: tổng quan dữ liệu của tài khoản.
- `GET /documents`: liệt kê tài liệu; có thể lọc bằng `subject_id`.
- `GET /subjects/{subject_id}/documents`: liệt kê tài liệu trong môn.
- `POST /subjects/{subject_id}/documents`: upload PDF dạng multipart.
- `GET /documents/{document_id}`: metadata.
- `POST /documents/{document_id}/process`: trích xuất/chia chunks cho PDF chưa được xử lý; không ghi đè chunks hiện có.
- `GET /documents/{document_id}/chunks`: nội dung đã trích xuất.
- `GET /documents/{document_id}/file`: file PDF.
- `DELETE /documents/{document_id}`: xóa tài liệu nếu không có dữ liệu học tập liên quan.
- `POST /documents/{document_id}/index`: tạo embedding cho chunks chưa được lập chỉ mục; yêu cầu cấu hình AI provider.

Các truy vấn môn học, tài liệu và chunks được giới hạn theo người dùng đã xác thực.

## AI Chat

- `GET /chat/status`: trạng thái cấu hình AI hiện tại, không trả API key.
- `POST /chat/ask`: hỏi theo một môn học, tài liệu, hoặc tiếp tục cuộc hội thoại.
- `GET /chat/conversations`: danh sách hội thoại của tài khoản hiện tại.
- `GET /chat/conversations/{conversation_id}`: đọc lịch sử và nguồn trích dẫn.

AI mặc định tắt; `GET /chat/status` cho biết trạng thái mà không tiết lộ secret. Chat yêu cầu các PDF trong phạm vi đã có embedding. Nếu chưa, API trả `409` và ứng dụng cho phép chủ động lập chỉ mục. Cấu hình AI chỉ nằm ở backend. Hỏi đáp thật chưa được xác minh nếu chưa có AI key và chấp thuận chi phí; không dùng nội dung PDF nào khi chạy mock tests. Chưa có endpoint quiz.

## Flashcard và ôn tập

Các endpoint yêu cầu đăng nhập. Tính năng đang bị khóa mặc định cho đến khi migration `20261130_0002` được duyệt, áp dụng trên database mục tiêu và `FLASHCARDS_ENABLED=true`.

- `GET /flashcards/status`: trạng thái tính năng và AI đề xuất.
- `GET, POST /flashcards/decks`: liệt kê/tạo bộ thẻ theo môn học hoặc tài liệu.
- `GET, PATCH, DELETE /flashcards/decks/{deck_id}`: xem/sửa/xóa bộ thẻ.
- `GET /flashcards/cards`: danh sách thẻ; hỗ trợ `deck_id` và `due_only`.
- `POST /flashcards/decks/{deck_id}/cards`: tạo thẻ thủ công.
- `GET, PATCH, DELETE /flashcards/cards/{card_id}`: xem/sửa/xóa thẻ.
- `POST /flashcards/cards/{card_id}/reviews`: ghi một trong bốn mức `again`, `hard`, `good`, `easy`; có version check và request idempotency.
- `GET /flashcards/reviews`: lịch sử ôn theo người dùng, tùy chọn lọc `card_id`.
- `POST /flashcards/decks/{deck_id}/suggestions`: đề xuất tối đa 5 thẻ từ PDF; cần bật riêng `FLASHCARDS_AI_ENABLED`, `AI_ENABLED` và cấu hình key.
- `GET /flashcards/weaknesses`: thống kê kết quả quiz đã lưu; có thể lọc `subject_id`.

Xem quy tắc lịch ôn, cấu trúc migration và hướng dẫn bật trên database test tại [FLASHCARDS_GUIDE.md](FLASHCARDS_GUIDE.md).

## OpenAPI

- `GET /docs`: Swagger UI.
- `GET /redoc`: ReDoc.
- `GET /openapi.json`: hợp đồng máy đọc được.
