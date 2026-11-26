# Yêu cầu đồ án

## Đề tài và phạm vi

**Xây dựng ứng dụng di động đa nền tảng hỗ trợ tự học từ tài liệu môn học tích hợp trí tuệ nhân tạo.** Đối tượng chính là sinh viên. Ưu tiên chức năng cốt lõi, cấu trúc dễ bảo trì và khả năng giải thích khi bảo vệ.

Các yêu cầu trong tài liệu này được tổng hợp từ nội dung người dùng cung cấp. Chưa có đặc tả Use Case chính thức; không gán mã UC01–UC13.

## Yêu cầu đã xác định

- Flutter/Dart, Material Design 3, Windows 11, VS Code; đích demo Chrome và Android.
- Backend Python FastAPI; Firebase Authentication, Cloud Firestore, Firebase Storage; API mô hình ngôn ngữ lớn đặt ở backend.
- Tài khoản sinh viên; danh sách và chi tiết môn học; tải/lưu/xem PDF; tóm tắt; chat theo tài liệu; quiz; lịch sử hỏi đáp và kết quả cơ bản; hồ sơ.
- Màn hình dự kiến: splash, đăng nhập, đăng ký, trang chủ, môn học, chi tiết môn học, tài liệu, tải PDF, xem PDF, tóm tắt, chat, quiz, lịch sử, hồ sơ.
- UI responsive, màu thống nhất, widget tái sử dụng, trạng thái loading/empty/error.
- Backend phải xác minh token, kiểm tra quyền tài liệu, trích xuất và chia đoạn PDF, JSON có cấu trúc, xử lý lỗi và giới hạn yêu cầu.
- AI ưu tiên nội dung tài liệu; thông báo khi thiếu thông tin; xem xét RAG cho tài liệu dài. Không lưu khóa AI trong mobile.
- Tổ chức `flutter/` (SDK không sửa), `mobile/`, `backend/`, `docs/`, `diagrams/`, README.
- Không xóa/ghi đè source cũ, không tự đổi cấu hình hệ thống Windows. Mỗi giai đoạn có mã nguồn, hướng dẫn và kiểm chứng thực tế.

## Giai đoạn 1

- Tái sử dụng project mobile hiện có, bổ sung entrypoint độc lập.
- Backend `/health` công khai, không dữ liệu cá nhân; chưa có nghiệp vụ tài khoản/PDF/AI.
- Khung Flutter có theme và các vùng điều hướng cơ bản; không giả lập dữ liệu học tập thật.
- Có kiểm tra, tài liệu chạy và ghi rõ phần chưa được kiểm chứng.

## Đề xuất kiến trúc dữ liệu cho giai đoạn sau

Đây là đề xuất để thảo luận, chưa phải schema hoặc security rules đã triển khai. ID người dùng lấy từ Firebase UID, thời gian dùng server timestamp. Không lưu mật khẩu trong Firestore.

| Collection/đường dẫn đề xuất | Trường chính | Quan hệ và truy cập dự kiến |
|---|---|---|
| `users/{uid}` | displayName, email, createdAt, updatedAt | Người dùng đọc/cập nhật trường hồ sơ cho phép của chính mình |
| `users/{uid}/subjects/{subjectId}` | name, description, color, createdAt, updatedAt | Môn thuộc người dùng; kiểm tra chuỗi và giới hạn |
| `users/{uid}/documents/{documentId}` | subjectId, title, storagePath, mimeType, sizeBytes, pageCount, status, createdAt | subjectId phải thuộc cùng uid; status do backend quản lý |
| `.../documents/{documentId}/chunks/{chunkId}` | text, pageStart, pageEnd, chunkIndex, tokenCount | Backend ghi; dữ liệu trích xuất được bảo vệ như PDF gốc |
| `users/{uid}/conversations/{conversationId}` | documentId, title, createdAt, updatedAt | Hội thoại theo tài liệu thuộc cùng uid |
| `.../conversations/{conversationId}/messages/{messageId}` | role, content, sources, createdAt | Backend ghi phản hồi AI; tránh client giả mạo vai trò assistant |
| `users/{uid}/quizzes/{quizId}` | documentId, title, questionCount, createdAt | Backend tạo từ tài liệu thuộc người dùng |
| `.../quizzes/{quizId}/questions/{questionId}` | prompt, options, sourcePages, order | Đáp án đúng lưu riêng ở backend để tránh lộ khi thi |
| `users/{uid}/quizResults/{resultId}` | quizId, answers, score, total, completedAt | Backend tính điểm và ghi; người dùng đọc kết quả của mình |

Storage đề xuất: `users/{uid}/documents/{documentId}/original.pdf`. Áp dụng rules mặc định từ chối, yêu cầu `request.auth.uid == uid`, kiểm tra kích thước/MIME và quyền ghi từng loại dữ liệu. Firebase Admin SDK bỏ qua rules nên backend vẫn phải tự xác minh uid và quyền sở hữu trên mọi thao tác. Schema, index, giới hạn và rules sẽ được kiểm thử ở các giai đoạn tương ứng.

## Các quyết định cần làm rõ trước tích hợp

- Đặc tả Use Case chính thức, vai trò người dùng và tiêu chí chấm đồ án.
- Firebase project/config, vùng dữ liệu, cấu hình Storage và hạn mức chi phí.
- Nhà cung cấp AI, mô hình, ngân sách; chính sách lưu tài liệu và hội thoại.
- Giới hạn dung lượng/số trang, ngôn ngữ PDF; có cần OCR, tài liệu scan và xử lý nền không.
- Android package ID chính thức, tên sản phẩm cuối cùng, nền tảng phát hành.
- Đặc tả quiz, cách tính điểm, thời gian lưu lịch sử và yêu cầu dẫn nguồn.

Tên hiển thị tạm thời trong khung ứng dụng là **Tự Học AI**. Chưa thay application ID hoặc cấu hình Firebase.
