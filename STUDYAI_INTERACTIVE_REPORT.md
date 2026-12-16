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

## Cập nhật tiếp tục StudyAI 2.0 — 17/12/2026

- Đối chiếu source cho thấy bottom navigation thực tế chỉ có bốn tab, dù báo cáo trước ghi năm. Đã khôi phục năm tab **Trang chủ, Lộ trình, Tài liệu, Ôn tập, Cá nhân**.
- Khi có lộ trình đang học, Trang chủ đưa **Bài học hôm nay / Tiếp tục học** lên trước công cụ và không còn quảng bá tạo lộ trình mới.
- Đã khôi phục ba file bị thiếu trong working tree từ `HEAD` theo xác nhận của người dùng.
- Xác minh mới nhất: 241 backend tests đạt, 30 test PostgreSQL tùy chọn bỏ qua; 39 frontend tests đạt; TypeScript và ESLint đạt.
- Chrome E2E đạt với FastAPI cục bộ và SQLite cô lập; AI là mock, không gọi Gemini thật và không ghi Neon. E2E HTTP fixture cũng đạt, không có request ra ngoài. Ảnh kiểm thử: [báo cáo chi tiết và tám màn hình](mobile-rn/STUDYAI_WORKFLOW_REPORT.md).
- Ảnh tham chiếu `docs/design-reference/studyai-ui-reference.png` vẫn không có trong workspace, nên chưa thể xác nhận so sánh pixel.
- Chưa xác minh Gemini thật hoặc PostgreSQL/Neon hiện tại. Không chạy migration, commit hay push.

## Kiểm kê Phase 1 — tích hợp và điểm chặn

- Source hiện dùng Expo Router/React Native Web, FastAPI, SQLAlchemy và các model PostgreSQL hiện có; không cần khởi tạo hệ thống mới. Backend source Alembic head là `20261216_0005`; trạng thái migration của database đang cấu hình chưa được kiểm tra.
- API thật đã có cho upload/xử lý PDF, Chat RAG và trích dẫn, curriculum/lộ trình, Quiz và chấm điểm, Flashcard/review, tóm tắt và thống kê. Các bản ghi PDF, hội thoại, quiz/kết quả, lộ trình/bài học, flashcard/review có model DB; riêng curriculum draft và PDF summary dùng artifact trong storage.
- Điểm nghẽn runtime: `AI_ENABLED=false`, `study_plans_enabled=false`, `study_goals_enabled=false`, `flashcards_enabled=false` là mặc định source; `/study/status.enabled=false` ở lần runtime local gần nhất. Do đó có code không đồng nghĩa endpoint đang dùng được. Không bật cờ vì chưa xác nhận DB TEST, trạng thái schema và quyền/budget Gemini.
- Gemini provider có triển khai SDK thật nhưng chưa được gọi trong lượt này; lỗi quyền 401 đã gặp trước đó vẫn chưa được giải quyết. Quiz/summary/Chat E2E trước đây dùng fixture/mock, không chứng minh kết quả Gemini thật.
- Ảnh người dùng gửi là màn hình hiện tại của `/study/new`, không phải ảnh tham chiếu tám màn hình. Cần cung cấp ảnh tham chiếu tại `docs/design-reference/studyai-ui-reference.png` trước khi tiếp tục redesign.
- Tiến độ Phase 1: audit source/API/model hoàn tất; audit database live bị chặn vì chưa xác định TEST hay Production. Không sửa `.env`, chạy migration, tạo Gemini request, commit hoặc push.

## Cập nhật lộ trình cá nhân hóa — 17/12/2026

- Đã sửa luồng chỉnh mục tiêu của curriculum Gemini: thời lượng bài chưa hoàn thành được tính lại theo trình độ và điểm mục tiêu mới; tiêu đề và bài đã hoàn thành được giữ nguyên. Việc chỉnh lịch không gọi Gemini lại.
- Màn hình nhập ngày thi và bước xác nhận hiển thị số ngày còn lại; thời lượng mặc định 60 phút/ngày được ghi rõ và chỉnh sửa được. Chi tiết lộ trình hiển thị số chủ đề đã phân tích và số bài học; API thêm `topic_count` tương thích ngược, lấy từ topic refs/tên chủ đề đã lưu. Không thêm cột hoặc migration.
- Giới hạn được xác minh trong source: Gemini hiện chỉ nhận đúng một PDF cho mỗi curriculum; API rule-based hỗ trợ nhiều tài liệu. UI nêu giới hạn đó khi mục tiêu cá nhân bật.
- Fixture kiểm thử xác nhận Gemini nhận đúng PDF, mục tiêu 9/10, mức foundation, 60 phút/ngày và số ngày đến thi; đổi sang confident/7/10 tạo thời lượng bài chưa hoàn thành khác và giữ bài đã hoàn thành. Đây **không** phải kiểm thử Gemini thật.
- Chrome E2E sau khi build lại đạt trên FastAPI và SQLite cô lập; có kiểm tra bộ đếm ngày, mặc định 60 phút và số chủ đề hiển thị. AI dùng mock, 0 Gemini thật, 0 Neon writes. [Kết quả](backend/.test-artifacts/completion-ffaa933f-6f5d-4f8f-9301-bb50f4c25de8/result.json) · [Wizard](backend/.test-artifacts/completion-ffaa933f-6f5d-4f8f-9301-bb50f4c25de8/plan-wizard-390.png) · [Chi tiết lộ trình](backend/.test-artifacts/completion-ffaa933f-6f5d-4f8f-9301-bb50f4c25de8/plan-detail-390.png).
- Runtime vẫn bị chặn: `AI_ENABLED=false`, `study_plans_enabled=false`, `study_goals_enabled=false`; ứng dụng thường không khởi tạo generator/call limit của curriculum. Khóa Gemini chỉ được kiểm tra trạng thái đã cấu hình, không xuất giá trị. Không gửi Gemini request.
- PostgreSQL/Neon chưa được kết nối; chưa xác định database đang cấu hình là TEST hay Production. Không chạy migration hoặc ghi DB.
