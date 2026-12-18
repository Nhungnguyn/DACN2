# Bàn giao luồng bài học StudyAI

## Nguyên nhân

Lộ trình theo quy tắc tạo nhiệm vụ đọc theo số trang. Màn chi tiết chỉ tìm nội dung cho nhiệm vụ có mã `gemini:`, vì vậy các nhiệm vụ đọc cũ không có bài giảng dù PDF đã được trích xuất. Luồng phân tích theo chủ đề đã có nhưng phiên local chưa nối nó với dịch vụ Gemini.

## Luồng sau khi sửa

1. Người học chọn PDF đã xử lý, ngày thi, mục tiêu, trình độ và thời lượng. Khi Gemini khả dụng, màn Tạo lộ trình ưu tiên phương thức phân tích theo chủ đề. Người học xem phạm vi và số lượt dự kiến, xác nhận danh sách chủ đề rồi xem trước lịch trước khi lưu.
2. Backend kiểm tra văn bản nguồn, mã đoạn và khoảng trang. Các bài đã kiểm chứng có thể dùng nhiều trang. Backend xếp lịch theo thời gian và lưu nội dung cùng nhiệm vụ.
3. Khi mở một nhiệm vụ đọc có trang nguồn, StudyAI ưu tiên bài đã lưu. Nếu chưa có, StudyAI thử soạn một lần với trang được giao. Khi Gemini báo lỗi hoặc nguồn không đủ, ứng dụng hiện lý do, giữ lối mở PDF và chỉ gửi lại cùng phạm vi khi người học chủ động chọn thử lại.
4. Tab **Nội dung** hiển thị các khối mà Gemini chọn theo từng bài, chẳng hạn văn bản, công thức, code, bảng hoặc dòng thời gian. Bài đã lưu theo cấu trúc cũ vẫn hiển thị. Tab **Hỏi đáp AI** và **Quiz nhanh** dùng các đoạn PDF đã xác minh của bài.
5. Số phút học là số liệu tự khai. Bài được soạn theo luồng mới yêu cầu có ít nhất một câu Quiz đã trả lời trong một lượt nộp trước khi người học đánh dấu hoàn thành. Kết quả thấp được trình bày riêng dưới dạng gợi ý ôn tập. Người học chủ động tạo Flashcard hoặc áp dụng thay đổi lịch.

## Tệp và API chính

| Thành phần | Tệp chính | API |
| --- | --- | --- |
| Chủ đề, nội dung và nguồn | `app/services/study_curriculum.py`, `app/api/study_plans.py`, `app/schemas/study_curriculum.py` | `/study/curricula/quote`, `/study/curricula`, `/study/curricula/{id}/advance`, `/study/curricula/{id}/publish`, `GET` và `POST /study/tasks/{id}/lesson` |
| Quiz và tiến độ | `app/services/quiz_learning.py`, `app/api/quiz_learning.py`, `app/services/study_plans.py` | `/documents/{id}/quiz-suggestions`, `/quizzes/{id}/submissions`, `/study/tasks/{id}/progress`, `/study/assessments` |
| React Native | `mobile-rn/src/features/study/PlanFormScreen.tsx`, `TaskDetailScreen.tsx`, `mobile-rn/src/features/learning/StatisticsScreen.tsx`, `mobile-rn/src/services/studyPlans.ts` | Dùng lại API hỏi đáp `/chat/ask` và API Flashcard của bài `/study/tasks/{id}/flashcards` |
| Khởi động local | `app/core/config.py`, `scripts/run_test_backend.py` | `/study/status` trả khả năng soạn bài và lộ trình |

Migration `20261216_0005` đã định nghĩa `study_lesson_contents`. Nội dung dùng cặp chủ sở hữu và nhiệm vụ, liên kết `study_tasks` và `study_plans`; bằng chứng đọc từ `documents` và `document_chunks`. Quiz và kết quả dùng `quizzes`, `quiz_questions`, `quiz_results`. Tiến độ dùng trạng thái sẵn có của nhiệm vụ và nhật ký `study_sessions`. Bộ thẻ dùng `flashcard_decks` và `flashcards`. Không cần migration mới cho thay đổi này.

## Cấu trúc bài linh hoạt

`study_lesson_contents.content` lưu `blocks` theo thứ tự, cùng với các trang và đoạn nguồn đã xác minh. Gemini chọn loại khối dựa trên PDF. Backend kiểm tra hình dạng khối, dẫn chiếu và trích đoạn; công thức, code và ví dụ gắn nhãn PDF cần xuất hiện trong nguồn. Ví dụ tự tạo có nhãn riêng và không được gán trích dẫn. Bài học đã lưu trước khi có `blocks` tiếp tục dùng dữ liệu cũ.

Kiểm thử tạo ba PDF riêng có công thức, đoạn Python và dòng thời gian. Các PDF được trích xuất thật trong kiểm thử, còn đầu ra Gemini được mô phỏng theo từng tài liệu để kiểm tra các cấu trúc khác nhau và việc từ chối công thức bịa đặt.

## Kiểm tra và chạy local

89 kiểm thử backend đã đạt. Kiểm thử tích hợp dùng SQLite và phản hồi AI mô phỏng để kiểm tra cấu trúc động, nguồn PDF, lỗi 429, từ chối trích dẫn sai, mở lại bài, hỏi đáp, tạo Quiz, chấm điểm, hoàn thành bài và kiểm soát quyền sở hữu. Kiểm tra TypeScript và lint cho các tệp frontend đã sửa đều đạt.

Phiên phát triển chạy tại `http://localhost:8081/` với API ở cổng `18000`. Nếu cần khởi động lại API từ thư mục `backend`, đặt các biến trong phiên PowerShell:

```powershell
$env:STUDY_PLANS_ENABLED = 'true'
$env:STUDY_GOALS_ENABLED = 'true'
$env:FLASHCARDS_ENABLED = 'true'
.\.venv\Scripts\python.exe scripts/run_test_backend.py --local-gemini --port 18000
```

Ở terminal khác, chạy giao diện từ `mobile-rn`:

```powershell
$env:EXPO_PUBLIC_WEB_API_URL = 'http://127.0.0.1:18000'
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:18000'
npm.cmd run web -- --localhost --port 8081
```

Để thử, chọn một PDF có văn bản và xem trước phạm vi ở màn Tạo lộ trình, hoặc mở một nhiệm vụ đọc PDF đã có. Đợt kiểm tra này chưa xác minh một lượt Gemini thật. Nếu Gemini trả 429, nội dung đã lưu và trang PDF vẫn đọc được. Luồng soạn lộ trình theo chủ đề hiện nhận một PDF trong mỗi bản nháp. PDF scan chưa có OCR.
