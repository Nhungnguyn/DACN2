# StudyAI — kết quả hoàn thiện ngày 01/12/2026

## Kết luận

**PARTIAL đối với mục tiêu hoàn thành toàn bộ ứng dụng.** Đã chỉnh sửa code và chạy kiểm thử, bao gồm luồng Expo Web → FastAPI → SQL/file thật trong môi trường SQLite riêng với AI mock. Chưa đủ bằng chứng để tuyên bố demo toàn bộ trên Neon/Gemini/Expo Go thành công.

Không ghi dữ liệu Neon production, không chạy migration, không reset/downgrade, không gọi Gemini/OpenAI thật trong lượt này, không commit/push. `AI_ENABLED=false` được giữ trong `backend/.env`. Không đổi API key, DATABASE_URL hay JWT secret.

## Chức năng và phạm vi xác minh

| Chức năng | Kết quả | Bằng chứng và giới hạn |
|---|---|---|
| Đăng ký/đăng nhập, JWT, refresh/logout | PASS trong test | Test backend và HTTP tích hợp SQLite; Web đăng ký và khôi phục phiên qua cookie. PostgreSQL mới chưa kiểm thử. |
| Hồ sơ | PASS trong test | Thêm PATCH tên hiển thị, từ chối sửa role/email/id/password; hai tài khoản; UI lưu và mở lại giữ tên mới. |
| Môn học và quyền sở hữu | PASS trong test | CRUD, hai tài khoản; bắt IntegrityError cả lúc DELETE lẫn commit, trả 409 khi còn quan hệ thay vì lỗi chung. |
| PDF | PASS trong test | Parse PDF thật bằng pypdf; upload/download/xóa, path safety, 20 MB/100 trang, trạng thái không có text, chặn quá 100 trang, upload lặp không tạo file/chunk mới, lưu file qua khởi tạo lại app. |
| RAG có nguồn | PARTIAL | HTTP SQL/JWT/source/page và UI PASS với AI mock. Phép đo khoảng cách pgvector trong adapter SQLite được mock; chưa chứng minh truy xuất pgvector hay chất lượng Gemini/PDF thật bằng bài này. |
| Tóm tắt PDF toàn bộ/khoảng trang | PASS với AI mock; PARTIAL với dịch vụ thật | Không dùng top-k: lấy toàn bộ text theo trang, map/reduce nhiều bước; source ID/page được kiểm tra. Test PDF dài, lỗi provider, retry rõ ràng, lưu artifact và đọc lại. Chưa gọi Gemini tóm tắt PDF thật. |
| AI đề xuất Quiz | PASS với AI mock; PARTIAL với dịch vụ thật | 5/10/15 câu, đúng 4 lựa chọn, một chỉ số đúng, loại câu trùng/JSON lỗi/citation lạ; xem và sửa trước lưu. PDF dài lấy mẫu phân bố trên toàn phạm vi, UI/API báo rõ không bao phủ toàn văn. |
| Làm bài/chấm điểm/lịch sử/ôn câu sai | PASS trong test | Chấm backend; response làm bài không có đáp án; snapshot bất biến, idempotency khi nộp lại, kiểm tra revision, tính câu sai và bỏ trống, lịch sử cũ không bị sửa. Web thực hiện nộp bài và luyện lại câu sai. |
| Thống kê Quiz theo môn | PASS trong test | Tổng hợp điểm đã lưu, lọc chủ sở hữu trên các bảng, không dữ liệu thì không tạo tỷ lệ giả; hoạt động trên schema 0001, không cần Flashcard. |
| Flashcard | PARTIAL | Tận dụng model/schema chuẩn, topic/chunk/version/idempotency; test lịch ôn bốn mức, quyền sở hữu; HTTP SQLite ghi bốn rating. Production chưa có migration, tính năng vẫn tắt. |
| Lộ trình học tập | PARTIAL | Thuật toán quy tắc, tuần/tháng, ngân sách thời gian, trạng thái/tiến độ và quyền sở hữu có test; HTTP SQLite tạo plan và hoàn thành nhiệm vụ. Production chưa có migration, tính năng vẫn tắt. Không gọi đây là AI cá nhân hóa. |
| Expo Web | PASS trong môi trường test | Chrome thật 390 px chạy backend thật/SQLite/AI mock; thêm bài UI HTTP fixture kiểm tra responsive 320/390/1440, empty/loading/error, AI-off, deep links. |
| Android/iOS | NOT TESTED trên thiết bị | Đã export bundle thành công; chưa chạy Expo Go, chưa chứng minh SecureStore/DocumentPicker/mở PDF hoạt động trên máy thật. |
| Migration trên PostgreSQL test | NOT TESTED | Thiếu TEST_DATABASE_URL và xác nhận branch riêng; không dùng production để thay thế. |
| OCR cho PDF scan | NOT IMPLEMENTED | PDF không có lớp text nhận trạng thái failed và thông báo cần OCR; không giả nội dung. |
| Thống kê Quiz theo topic | NOT IMPLEMENTED với schema hiện tại | QuizQuestion chưa có trường topic; chỉ thống kê theo môn/tài liệu, không tự suy đoán topic. |

Không có bài kiểm tra cuối nào FAIL. Điều này không biến các mục PARTIAL/NOT TESTED thành PASS.

## Các thay đổi chính

### Tóm tắt

- Giữ kiến trúc artifact private trong storage backend, không thêm bảng production.
- Sắp chunk theo trang, hỗ trợ toàn bộ PDF hoặc khoảng trang hợp lệ.
- Mỗi `advance` tối đa một lần gọi provider; UI chỉ chạy chuỗi có giới hạn sau xác nhận số lần gọi tối đa. Có tạm dừng sau lần đang chạy; lỗi không tự retry. Người dùng có thể chủ động thử lại bước lỗi.
- Lưu trạng thái failed khi provider lỗi; không bỏ qua phần chưa tóm tắt. Có nút chạy từng phần.
- Artifact nằm cùng storage phát triển; cần sao lưu volume để giữ sau khi triển khai lại. Chưa có hàng đợi tác vụ nền/distributed worker hoặc kho summary trong PostgreSQL.

### Quiz

- Tái sử dụng `quizzes`, `quiz_questions`, `quiz_results` và cột JSONB answers có sẵn; không tạo hệ thống Quiz thứ hai.
- AI chỉ đề xuất, không tự lưu. Giao diện cho chọn 5/10/15, duyệt/sửa/bỏ câu rồi lưu.
- Dữ liệu AI được kiểm tra; nguồn chỉ được lấy từ chunk đã thực sự cấp cho AI. Không tự tạo số trang.
- Đề mới/chỉnh sửa tạo revision độc lập; snapshot lúc nộp lưu trong answers, giữ điểm/đáp án/giải thích lịch sử.
- Với kết quả cũ thiếu snapshot, giữ điểm và hiển thị thiếu lịch sử, không suy đoán số câu bỏ trống hay đáp án từ đề hiện tại.
- Thống kê không phụ thuộc các bảng Flashcard chưa áp dụng; câu bỏ trống tính vào tổng câu không đúng.

### Giao diện và tài khoản

- Trang chi tiết PDF có đường đi rõ tới Hỏi AI, Tóm tắt bằng AI và Tạo Quiz bằng AI; giữ empty/loading/error/disabled state.
- Hồ sơ chỉnh sửa tên hiển thị bằng JWT hiện tại; không tạo cơ chế đăng nhập mới.
- Ôn tập có đường dẫn thống kê thực từ bài đã nộp. Flashcard/Lộ trình tiếp tục báo đang hoàn thiện khi backend tắt tính năng.

## File tạo/sửa trong lượt hoàn thiện này

Backend:

- `backend/app/core/config.py`, `backend/.env.example`: mặc định model chat `gemini-3.5-flash-lite`, giới hạn PDF 20 MB/100 trang.
- `backend/.env`: chỉ cập nhật cấu hình không bí mật về model, số trang và AI tắt; file được Git ignore, không ghi lại nội dung trong báo cáo.
- `backend/app/api/auth.py`, `backend/app/schemas/auth.py`: cập nhật hồ sơ.
- `backend/app/api/subjects.py`: xử lý xung đột FK khi xóa môn.
- `backend/app/api/documents.py`: định danh upload từ owner/môn/SHA256 nội dung, khóa môn để tránh upload trùng đồng thời; file hiện có được giữ nguyên. Không tự gộp tài liệu legacy.
- `backend/app/services/document_summary.py`: thứ tự trang và trạng thái lỗi.
- `backend/app/services/quiz_learning.py`, `backend/app/schemas/document_learning.py`, `backend/app/api/quiz_learning.py`: kiểm tra AI Quiz, nguồn, số câu, kết quả và API thống kê.
- Mới `backend/app/services/quiz_statistics.py`.
- `backend/tests/test_document_learning.py`, `backend/tests/test_gemini_provider.py`, `backend/tests/test_neon_document_learning.py`; mới `backend/tests/test_completion.py`, `backend/tests/test_local_end_to_end.py`.
- Mới `backend/testing/local_app.py`, `backend/scripts/local_e2e_server.py`: adapter test SQLite riêng, mock AI/cosine distance và chặn outbound AI; không được dùng như backend production.

Frontend:

- `mobile-rn/src/features/learning/SummaryScreen.tsx`, `learningState.ts`, `QuizCreateScreen.tsx`, `QuizResultScreen.tsx`.
- Mới `mobile-rn/src/features/learning/StatisticsScreen.tsx`, `ProfileScreen.tsx`.
- Mới `mobile-rn/src/app/learning/statistics.tsx`, `mobile-rn/src/app/profile.tsx`; cập nhật `mobile-rn/src/app/_layout.tsx` để bảo vệ route.
- `mobile-rn/src/auth/AuthContext.tsx`, `mobile-rn/src/services/api.ts`, `documentLearning.ts`, `review.ts`.
- `mobile-rn/src/features/library/screens/HomeScreen.tsx`, `DocumentDetailScreen.tsx`, `SubjectDetailScreen.tsx`; `mobile-rn/src/features/library/components/UploadPdfDialog.tsx`; `mobile-rn/src/features/learning/ReviewHubScreen.tsx`.
- `mobile-rn/tests/document-learning-client.test.mjs`, `mobile-rn/package.json`; mới `mobile-rn/scripts/browser-completion-test.mjs`. `mobile-rn/scripts/browser-ui-test.mjs` bổ sung kiểm tra cổng bận trước chạy và dùng cổng Chrome 18117.

Tài liệu: báo cáo này, `docs/STUDYAI_DEMO_2026_12_01.md`, cập nhật `docs/TEST_DATABASE_SETUP.md` để chỉ dùng script nâng cấp TEST có kiểm tra target thay cho lệnh Alembic có thể đọc URL ứng dụng.

Các file UI đã sửa trong lượt thiết kế lại trước đó vẫn được giữ; danh sách trên tập trung vào lượt hoàn thiện này. Không sửa ba migration hiện có.

## API đang kết nối

Tất cả API dữ liệu bên dưới yêu cầu JWT và kiểm tra quyền sở hữu; `/auth/me` sử dụng tài khoản từ JWT, không nhận user ID từ client.

| API | Chức năng |
|---|---|
| `GET/PATCH /auth/me` | Xem hồ sơ/cập nhật tên hiển thị; PATCH mới bổ sung. |
| `POST/GET /documents/{document_id}/summaries` | Tạo phạm vi tóm tắt không gọi AI / danh sách đã lưu. |
| `GET /summaries/{id}` | Xem trạng thái và nội dung đã lưu. |
| `POST /summaries/{id}/advance` | Tóm tắt/tổng hợp một bước có giới hạn. |
| `POST /documents/{document_id}/quiz-suggestions` | Một yêu cầu AI đề xuất 5/10/15 câu, chưa lưu đề. |
| `GET/POST /quizzes` | Danh sách/lưu bộ đề sau duyệt. |
| `GET /quizzes/{id}` | Bài làm không chứa đáp án đúng. |
| `GET /quizzes/{id}/author` | Dữ liệu sửa đề dành riêng chủ sở hữu. |
| `POST /quizzes/{id}/revisions` | Lưu phiên bản mới, giữ nguyên lịch sử cũ. |
| `POST /quizzes/{id}/submissions` | Chấm backend, lưu snapshot, idempotency bằng request_id. |
| `GET /quiz-results` | Lịch sử; hỗ trợ lọc tài liệu. |
| `GET /quiz-results/{id}?wrong_only=true` | Xem snapshot/câu sai hoặc bỏ trống. |
| `GET /quiz-statistics?subject_id={uuid}` | Thống kê điểm theo môn; API mới. |

Các API auth, subjects, documents, chat, Flashcard và planner hiện có được tái sử dụng, không thay thế framework hay provider.

## Database và migration

- Kiểm tra Neon **chỉ đọc** thấy revision ứng dụng `20261127_0001`, 10 bảng nghiệp vụ, pgvector 0.8.7; cột embedding kiểu vector không cố định dimension, chưa có vector lưu tại thời điểm kiểm tra.
- Không suy ra pipeline Gemini→pgvector đã chạy thành công chỉ từ schema tương thích 768 chiều.
- Chuỗi revision thực: `20261127_0001` → `20261130_0002` → `20261130_0003`.
- 0002 thêm `flashcard_decks`, `flashcards`, `flashcard_reviews`; 0003 thêm `study_plans`, `study_tasks`, `study_sessions`.
- **Không tạo migration mới trong lượt này. Không áp dụng migration nào trên PostgreSQL, kể cả test do chưa có target.** Không sửa migration 0001, 0002, 0003.
- Tạo 16 bảng bằng metadata trong SQLite test chỉ xác minh một phần quan hệ và luồng SQL, không chứng minh migration PostgreSQL/UNIQUE/CHECK/pgvector hoạt động.
- Production vẫn thiếu 6 bảng trên; không bật hai tính năng trước khi kiểm tra migration test và được duyệt production.

## Kết quả chạy thực tế

| Kiểm tra | Kết quả |
|---|---|
| Backend `python -m pytest -q` | **186 PASS, 24 SKIPPED, 0 FAIL**; 46,20 giây ở lần cuối. |
| PostgreSQL integration | **24 SKIPPED**: chưa có TEST_DATABASE_URL; preflight trả NOT TESTED, không fallback production. |
| Frontend `npm.cmd test` | **27 PASS, 0 FAIL** (5 API + 5 Flashcard + 5 planner + 7 learning + 5 presentation). |
| `npm.cmd run typecheck` | PASS, exit 0. |
| `npm.cmd run lint` | PASS, exit 0. |
| Export Expo Web | PASS, 892 modules. |
| Export Android/iOS | PASS, Android 1229 modules/iOS 1235 modules; không phải chạy trên điện thoại. |
| `python -m pip check` | PASS. |
| Chrome → FastAPI thực/SQLite/AI mock | PASS: đăng ký/khôi phục phiên, môn học, DocumentPicker/parse PDF thật, chat/index mock, tóm tắt, đề Quiz/làm/chấm/ôn sai, thống kê, cập nhật hồ sơ. |
| Chrome UI HTTP fixtures | PASS: 320/390/1440 px, empty/loading/error/retry, AI tắt, 10 deep links Flashcard/planner không bị mất và không lộ thuật ngữ migration. |
| Gemini/PDF thực trong lượt này | NOT TESTED, 0 lời gọi API thật. Smoke trước đó đã nhận HTTP 200 cho một chat gemini-3.5-flash-lite và một embedding gemini-embedding-001 768 chiều; không phải bằng chứng chất lượng RAG. |
| Expo Go Android/iOS | NOT TESTED trên thiết bị thật. |

Artifact Web/backend thật lần cuối tại `backend/.test-artifacts/completion-195e33e9-5ed3-4c1e-8314-38bfd5f99bba/result.json`, kèm ảnh PDF/chat/summary/kết quả/thống kê. Artifact responsive/fixture tại `mobile-rn/.expo/ui-review/4dd1072e-0b37-4c59-8734-788245d15a5a/result.json`. Đây là dữ liệu kiểm thử được gắn MOCK AI hoặc HTTP fixture, không trình bày như kết quả Gemini thật. `.test-artifacts`, `dist`, `.expo` và `.env` được Git ignore.

Một số lần khởi chạy Chrome trong sandbox gặp `CDP timeout Page.enable` trước khi mở app. Chạy lại ngoài sandbox đã PASS cả hai bộ browser test; không thay đổi logic ứng dụng để bỏ qua lỗi này. Nếu dùng môi trường agent bị giới hạn tiến trình trình duyệt, cần quyền chạy Chrome ngoài sandbox hoặc chạy các lệnh browser test trực tiếp từ terminal Windows.

## Việc còn chặn và ưu tiên trước bảo vệ

1. **Cao:** cấu hình branch PostgreSQL test độc lập; chạy 0002 rồi 0003 trên TEST bằng script an toàn; chạy 24 integration tests và kiểm tra constraint/rollback. Chưa thể thực hiện khi thiếu URL test.
2. **Cao:** xin phạm vi/quota Gemini mới cho một PDF tiếng Việt ngắn, rồi kiểm tra index/query/source, summary, Quiz với Gemini thật. Quyền smoke hai lời gọi cũ đã dùng; lượt này không sử dụng lại.
3. **Cao:** kiểm tra Expo Go trên điện thoại thật: đăng nhập lại, SecureStore, DocumentPicker, mở PDF, mạng LAN, tiến trình tóm tắt và nộp Quiz khi mất mạng.
4. **Cao nếu muốn demo đủ Flashcard/planner trên database ứng dụng:** sau test migration PASS mới đề nghị duyệt nâng cấp production, sao lưu và bật tính năng. Hiện vẫn tắt an toàn.
5. **Trung bình:** backup storage PDF/summary; summary hiện dùng khóa và storage local cho phát triển, chưa phải hệ thống worker đa máy.
6. **Giới hạn công khai:** không OCR; Quiz dài lấy mẫu; chưa có Quiz topic analytics trong schema hiện tại. Không tạo dữ liệu/đánh giá năng lực giả để bù phần thiếu.

Hướng dẫn chạy và checklist demo: [STUDYAI_DEMO_2026_12_01.md](STUDYAI_DEMO_2026_12_01.md).
