# Nâng cấp luồng học tập tương tác

`mobile-rn` dùng Expo Router và React Native, gọi FastAPI qua client có Bearer token. Backend dùng SQLAlchemy và PostgreSQL, với API truy vấn trong phạm vi chủ sở hữu. Các schema `GroundedLessonsOutput`, `GroundedLesson`, `SinglePassTopic` nằm trong `backend/app/schemas/study_curriculum.py`. Service curriculum nằm trong `backend/app/services/study_curriculum.py`. Trang chủ nằm trong `mobile-rn/src/features/library/screens/HomeScreen.tsx`, và bài học ở `mobile-rn/src/features/study/TaskDetailScreen.tsx`. Tìm kiếm trong workspace không thấy `STUDYAI_CURRICULUM.md`.

## Kiểm kê trước khi triển khai

| Chức năng | Đã có | Hoạt động đã xác minh trước đợt này | Cần bổ sung |
| --- | --- | --- | --- |
| Upload PDF | Expo DocumentPicker, API multipart, xử lý PDF, văn bản và trang nguồn trong `document_chunks` | Chrome với FastAPI và kho tệp cô lập | Lối vào học từ PDF đã xử lý với ý định học rõ ràng |
| Gemini | Provider backend, phân tích theo nhóm chunk, phiên curriculum duyệt theo phạm vi và ngân sách | Hai giai đoạn đã chạy với fixture. Lượt Gemini thật thành công còn cần xác minh | Chọn trọng tâm sau khi đối chiếu nguồn, giữ giới hạn và phê duyệt hiện có |
| Chat PDF | Phạm vi PDF hoặc bài học, hội thoại, trích dẫn mở đúng trang | Chrome với FastAPI và provider fixture | Đưa vào luồng chọn cách học |
| Quiz | Tạo đề PDF hoặc bài học, bản đề chưa có đáp án, chấm backend, snapshots và câu sai | Chrome với FastAPI và provider fixture | Phản hồi từng câu và tái sử dụng câu sai theo nguồn |
| Tạo bài học | Phân tích chủ đề, xác nhận, soạn, xác minh, lưu nội dung vào JSONB theo nhiệm vụ | Fixture qua API và kiểm tra khởi động lại cục bộ | Danh mục chủ đề ưu tiên và trình bày theo chương |
| Lộ trình học | Mục tiêu, lịch, xem trước, chỉnh thứ tự, dời lịch, tiến độ | Chrome với FastAPI | Danh mục bài theo thứ tự, tiếp tục bài đang học |
| Flashcard | Bộ thẻ, ôn, lưu đánh giá, thống kê câu yếu, gợi ý AI toàn nguồn | Ôn và lưu đánh giá qua Chrome với FastAPI | Giới hạn đề xuất Gemini theo nguồn bài đang học |
| Tiến độ | `study_tasks`, `study_sessions`, kết quả Quiz, lượt ôn Flashcard | Chrome tải lại và khởi động lại backend SQLite | Làm nổi bật bài đang học và phân biệt số liệu từng hoạt động |

## Thứ tự triển khai

1. Dùng lại quyền sở hữu, bảng và quy trình xử lý PDF. Thêm cách học từ PDF, xác nhận chủ đề ưu tiên và danh mục bài.
2. Nối đọc bài, Hỏi đáp, Quiz, Flashcard qua ID của bài và PDF hiện có. Thêm phản hồi từng câu qua backend.
3. Dùng bảng tiến độ, kết quả Quiz và lượt ôn hiện có. Chạy kiểm thử theo giai đoạn rồi kiểm tra luồng Chrome và ghi riêng kết quả PostgreSQL/Gemini thật.
