# Tóm tắt PDF và Quiz — 30/11/2026

## Phạm vi và kết luận

Đã triển khai backend và giao diện React Native cho tóm tắt toàn bộ PDF/khoảng trang, tạo đề thủ công hoặc xem trước gợi ý AI, làm bài, chấm điểm trên server, lịch sử và ôn câu sai. **PARTIAL về kiểm chứng tích hợp thực tế**: các test tự động dùng AI giả lập; chưa thử trên điện thoại, với AI thật hoặc database test PostgreSQL riêng. Không gọi AI trả phí, không thay đổi Neon, không commit/push.

## Thiết kế tóm tắt

- Dùng toàn bộ `document_chunks` trong phạm vi trang, không dùng tìm kiếm top-k của chat RAG. PDF cần được trích xuất thành công; không có OCR. Báo rõ các trang không có văn bản.
- Chia văn bản thành batch tối đa 14.000 ký tự; xử lý tối đa 160 batch. Map từng batch rồi reduce theo nhóm 4 đến kết quả cuối. Vượt giới hạn sẽ yêu cầu chọn khoảng trang nhỏ hơn, không âm thầm bỏ nội dung.
- Tạo tác vụ chỉ chuẩn bị dữ liệu, không gọi AI. Mỗi lần người dùng nhấn tiếp tục gọi tối đa một lượt provider; không tự retry. UI cho biết tiến độ và số lượt tối đa dự kiến, đây không phải dự toán tiền.
- Lưu tác vụ riêng tư dưới `STORAGE_DIR/.summaries/<owner>/<id>.json`, ghi file nguyên tử và khóa liên tiến trình. Có thể tiếp tục sau khi mở lại ứng dụng. Tác vụ hoàn thành được đọc lại mà không gọi AI.
- Kết quả AI phải qua Pydantic và chỉ được trích dẫn chunk đã cấp. Trang nguồn lấy từ metadata chunk, không lấy số trang do AI tự tạo. Kiểm tra này không thay thế đánh giá chất lượng nội dung AI thật.
- Khóa còn lại sau khi backend bị dừng đột ngột cần quản trị viên kiểm tra trước khi gỡ. Timeout hoặc lỗi lưu sau khi provider xử lý có thể đã phát sinh phí; retry thủ công không bảo đảm chỉ tính phí một lần.
- Đây là lưu trữ phát triển, chưa có hàng đợi nền, quota hay tự dọn tác vụ cũ. Xóa PDF khiến API tác vụ cũ không truy cập được, nhưng chưa tự xóa artifact trên đĩa. Danh sách duyệt tối đa 500 artifact gần nhất của người dùng, trả tối đa 20 tác vụ của tài liệu.

## Thiết kế Quiz và database

- Tận dụng đúng các bảng `quizzes`, `quiz_questions`, `quiz_results` của revision `20261127_0001`. Không thêm bảng/cột hoặc migration trong lượt này.
- Mỗi đề gồm 1–30 câu; mỗi câu 2–6 lựa chọn. API làm bài không trả đáp án/giải thích. API tác giả trả đáp án cho chủ sở hữu để chỉnh sửa; đây là hệ thống tự học, không phải thi chống gian lận.
- Chỉnh sửa tạo đề mới qua `/revisions`, giữ nguyên đề và kết quả cũ. Chưa có cột lưu cây quan hệ giữa các phiên bản.
- Backend tạo mã phiên nộp UUID, kiểm tra revision SHA-256, tự chấm điểm và tính cả câu bỏ trống là sai. Payload không cho phép client gửi điểm. Nộp lại cùng mã và nội dung trả cùng kết quả; đổi nội dung với cùng mã bị từ chối.
- `quiz_results.answers` vẫn giữ các khóa UUID câu hỏi → chỉ số lựa chọn để tương thích dữ liệu cũ. Khóa dự trữ `_studyai_quiz_v1` lưu schema, revision, tên đề, document ID và snapshot câu hỏi/lựa chọn/đáp án/giải thích/trang nguồn/kết quả. Thống kê và gợi ý hiện có đã đọc snapshot thay vì chấm lại bằng câu hỏi đã thay đổi.
- Kết quả cũ thiếu snapshot vẫn giữ điểm đã lưu, nhưng màn hình không dựng lại câu trả lời lịch sử không xác minh được. Không backfill hoặc sửa dữ liệu cũ.
- Ôn câu sai là chế độ tự luyện từ snapshot, không ghi đè điểm cũ. Làm lại đề tạo kết quả mới trên server. Bản nháp bài làm và mã retry chỉ giữ trong phiên màn hình; chưa khôi phục sau khi tắt ứng dụng.
- AI tạo tối đa 10 gợi ý mỗi lần; giới hạn đầu vào một batch 14.000 ký tự, vượt giới hạn phải chọn ít trang hơn. Không tự lưu kết quả AI; người dùng xem/sửa trước khi lưu. Không có trích dẫn ngoài nguồn đã xác minh.
- Các API đều kiểm tra JWT và quyền sở hữu, gồm tài liệu, đề và kết quả. Test có tài khoản thứ hai và yêu cầu không có token.
- Migration `20261127_0001` và các revision Flashcard/lộ trình `0002`, `0003` giữ nguyên. Không chạy upgrade/downgrade. Quiz/tóm tắt mới không phụ thuộc việc bật Flashcard/lộ trình; các tính năng đó vẫn cần quy trình phê duyệt riêng.

## API mới

Các đường dẫn dưới đây nằm trực tiếp tại backend, dùng Bearer access token:

| Method | Đường dẫn | Chức năng |
|---|---|---|
| POST | `/documents/{id}/summaries` | Chuẩn bị toàn bộ PDF hoặc khoảng trang |
| GET | `/documents/{id}/summaries` | Danh sách tác vụ tóm tắt |
| GET | `/summaries/{id}` | Đọc tiến độ/kết quả |
| POST | `/summaries/{id}/advance` | Xử lý thêm tối đa một lượt AI |
| GET, POST | `/quizzes` | Danh sách/tạo đề thủ công |
| GET | `/quizzes/{id}` | Đề để làm bài, không lộ đáp án |
| GET | `/quizzes/{id}/author` | Bản chỉnh sửa cho chủ sở hữu |
| POST | `/quizzes/{id}/revisions` | Tạo đề mới từ bản sửa |
| POST | `/documents/{id}/quiz-suggestions` | Gợi ý AI, chưa lưu |
| POST | `/quizzes/{id}/submissions` | Nộp bài, chấm điểm, lưu snapshot |
| GET | `/quiz-results?quiz_id=...` | Lịch sử có phân trang |
| GET | `/quiz-results/{id}?wrong_only=true` | Chi tiết/ôn câu sai |

## File tạo và chỉnh sửa

Backend mới:

- `app/schemas/document_learning.py`
- `app/services/document_summary.py`, `quiz_learning.py`, `quiz_history.py`
- `app/api/document_summary.py`, `quiz_learning.py`
- `tests/test_document_learning.py`, `test_neon_document_learning.py`

Backend sửa: `app/api/router.py`, `app/api/study_plans.py`, `app/services/learning_statistics.py`, `study_recommendations.py`, `ai_provider.py`. Adapter bỏ tham số reasoning không phù hợp khi gọi Responses bằng model không thuộc nhóm reasoning; chưa kiểm chứng provider thật.

Frontend mới:

- `src/services/documentLearning.ts`
- `src/features/learning/learningState.ts`
- `src/features/learning/{SummaryScreen,QuizListScreen,QuizCreateScreen,QuizTakeScreen,QuizHistoryScreen,QuizResultScreen}.tsx`
- `src/app/learning/summary/[id].tsx`, `quizzes/[id].tsx`, `quiz/[id].tsx`, `results/[id].tsx`, `result/[id].tsx`, `create-quiz.tsx`
- `tests/document-learning-client.test.mjs`

Frontend sửa: `src/app/_layout.tsx`, màn hình chi tiết tài liệu, màn hình xem Quiz trong tính năng study và `package.json` (thêm script test). Không thêm thư viện hoặc thay framework. README liên kết báo cáo này.

## Kết quả kiểm thử

| Kiểm tra | Kết quả thực tế |
|---|---|
| Toàn bộ backend, `pytest -q -rs -Werror` | PASS: 136 passed; 23 skipped vì thiếu cấu hình database test riêng |
| Test backend riêng tính năng mới | PASS: 13 test với SQLite in-memory, thư mục tạm, AI mock và chặn network AI |
| Frontend `test:api`, `test:flashcards`, `test:study`, `test:learning` | PASS: 20 test tổng cộng; 5 test learning dùng HTTP fixture cục bộ |
| `npx.cmd tsc --noEmit` | PASS |
| `npm.cmd run lint` | PASS |
| Export Expo Web | PASS, bundle 882 modules |
| Export Android JavaScript/Hermes | PASS, bundle 1219 modules; không phải APK hoặc test điện thoại |
| Kiểm tra phụ thuộc Python | PASS, không có dependency hỏng |
| PostgreSQL test branch, JSONB và khóa đồng thời thật | NOT TESTED: chưa có `TEST_DATABASE_URL` riêng |
| AI thật: nội dung, chất lượng, timeout, giá tiền | NOT TESTED; không gọi provider trả phí |
| Expo Go Android/iOS, thao tác cảm ứng và PDF viewer | NOT TESTED |

Test mới bao phủ toàn bộ văn bản đầu vào, map/reduce nhiều tầng, khoảng trang và trang không có text, trạng thái AI tắt, nguồn giả bị từ chối, khóa tác vụ, lỗi provider, tạo/sửa thành đề mới, nộp và retry, chống giả điểm, bỏ trống, quyền sở hữu, snapshot sau thay đổi câu hỏi, thống kê và dữ liệu lịch sử cũ. Các test frontend kiểm tra client HTTP và trạng thái dữ liệu, chưa phải test render toàn bộ màn hình.

## Chạy và kiểm tra bằng Expo Go

Giữ `AI_ENABLED=false` và các cờ AI khác tắt. Không thay secret hoặc bật AI chỉ để làm theo hướng dẫn này. Quiz thủ công dùng được khi AI tắt; tóm tắt chỉ chuẩn bị tác vụ, chưa sinh nội dung thật.

Terminal 1:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Terminal 2:

```powershell
cd D:\DACN2\mobile-rn
npx.cmd expo start --clear
```

Điện thoại và máy tính dùng cùng mạng. `EXPO_PUBLIC_API_URL` trong `mobile-rn/.env` phải là địa chỉ LAN của máy tính, dạng `http://<IP-LAN>:8000`, không dùng localhost trên điện thoại và không đặt secret backend ở frontend. Mở Expo Go tương thích SDK 58 và quét QR. Node hiện tại là 25.9, ngoài dải engine dự án; các kiểm tra ở trên đã chạy được nhưng chưa thay Node trong lượt này.

Luồng kiểm tra: đăng nhập → môn học → PDF đã xử lý → Quiz → tạo đề thủ công → làm bài (thử bỏ trống) → nộp → xem điểm, giải thích và ôn câu sai → sửa đề thành bản mới → xác minh lịch sử đề cũ. Tại PDF → Tóm tắt → để trống hai ô trang cho toàn bộ tài liệu hoặc nhập cả hai trang → chuẩn bị tác vụ. Khi AI tắt, việc xử lý phải báo chưa sẵn sàng, không hiển thị nội dung mock trong ứng dụng thật.

Để chạy test mock, không cần mở AI thật:

```powershell
cd D:\DACN2\backend
$env:AI_ENABLED='false'
$env:FLASHCARDS_AI_ENABLED='false'
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -rs -Werror
cd D:\DACN2\mobile-rn
npm.cmd run test:api
npm.cmd run test:flashcards
npm.cmd run test:study
npm.cmd run test:learning
npx.cmd tsc --noEmit
npm.cmd run lint
```

Muốn kiểm chứng PostgreSQL cần tạo test branch riêng và cấu hình theo `docs/TEST_DATABASE_SETUP.md`, không trỏ test vào database thật đang dùng. Chỉ thử AI thật sau khi chủ dự án phê duyệt model, giới hạn và chi phí. Chưa thể kết luận tính năng đã chạy thành công trên Expo Go hoặc AI thật.
