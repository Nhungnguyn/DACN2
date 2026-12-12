# STUDYAI — FULL PROJECT AUDIT

**Ngày:** 06/12/2026, UTC+7. **Workspace:** `D:\DACN2`. **Hình thức:** read-only audit source và database ứng dụng; integration tests chỉ trên TEST đã qua preflight; không gọi AI thật.

## 1. Executive Summary

**Chưa đủ bằng chứng để xác nhận StudyAI sẵn sàng demo và bảo vệ toàn bộ phạm vi chức năng đã mô tả.** Có thể demo có kiểm soát các chức năng nền tảng; không nên trình bày AI mock, bundle build hoặc kiểm thử backend như bằng chứng Chat AI đã chạy trên iPhone.

Các phần nền tảng đã có code, API và bằng chứng kiểm thử mới: Authentication/refresh/profile, phân quyền, CRUD môn học, upload/parse/chunk/download/delete PDF, Quiz lưu đề/làm bài/chấm backend/snapshot/idempotency/ôn câu sai/thống kê. Tóm tắt và AI Quiz có luồng end-to-end Web với AI mock. Gemini/RAG thật có bằng chứng lịch sử trên PostgreSQL TEST bằng PDF giả lập; không gọi lại trong audit này.

Kết quả mới:

| Kiểm tra | Kết quả |
|---|---|
| Backend toàn bộ, có PostgreSQL TEST opt-in | **217 PASS, 0 FAIL, 6 SKIPPED**, 140,46 giây |
| Frontend unit/API/presentation | **27 PASS, 0 FAIL, 0 SKIPPED** |
| TypeScript / ESLint | **PASS / PASS** |
| Python dependencies / syntax | pip check PASS; compileall PASS |
| Expo dependency compatibility check online | **FAIL**: ba package lệch bản vá được Expo đề nghị |
| Export Web / Android / iOS | **PASS / PASS / PASS**; chưa phải APK/IPA hay chạy thiết bị |
| Chrome Web → FastAPI → SQL/file thật riêng + AI mock | **PASS** |
| Chrome responsive/empty/loading/error/AI gates/deep links với HTTP fixtures | **PASS** |
| Gemini thật trong audit này | **NOT TESTED, 0 request** |
| Chat AI end-to-end trên iPhone | **NOT TESTED**, chưa có bằng chứng mới |

Những trở ngại chính: IP API mặc định lỗi thời; một file PDF thiếu trong storage TEST; AI mặc định tắt và database ứng dụng chưa có embedding; chưa kiểm thử tóm tắt/AI Quiz với Gemini thật; Flashcard/Lộ trình thiếu schema triển khai; chưa hoàn tất kịch bản iPhone. Ngoài ra, **33 file docs tracked đang bị xóa**, 22 link docs trong README hiện hỏng.

**Danh mục ưu tiên:** P0 = **0 lỗi đã xác nhận**; P1 = **6 vấn đề**; P2 = **5 vấn đề**; P3 = **3 cải tiến**. Đây là số mục trong danh sách ở phần 12, gồm lỗi, cấu hình chặn demo và khoảng trống kiểm chứng; không phải 14 lỗi phần mềm đã tái hiện. Không tự gán phần trăm hoàn thành.

### Phạm vi an toàn

- Không sửa source, `.env`, secrets, migrations, feature flags hoặc ledger.
- Không bật AI, gọi Gemini/OpenAI, reset/downgrade hoặc ghi database ứng dụng.
- Database ứng dụng được đọc trong transaction **READ ONLY**. TEST preflight PASS trước khi chạy tests có ghi; fixture PostgreSQL sử dụng transaction/savepoint rồi rollback.
- Có tạo cache/export/artifact kiểm thử trong các thư mục phát triển được ignore. Server TEST tạm dùng AI tắt, chỉ nhận GET health/docs/unauth probes và đã dừng. Browser E2E dùng SQLite/files riêng, không ghi Neon.
- File báo cáo này được tạo theo yêu cầu. Không tự khôi phục các tài liệu đã bị xóa hoặc sửa README.

## 2. Tổng quan kiến trúc

### Cấu trúc hiện tại

```text
D:\DACN2
  mobile-rn/       Bản ứng dụng hiện hành: Expo Router + React Native + TypeScript
    src/app/       30 route/layout files .tsx
    src/features/  library, chat, learning, flashcards, study
    src/services/  HTTP/JWT/PDF/Chat/Quiz/Flashcard/Study API clients
    src/auth/      AuthContext, phiên đăng nhập
    tests/         5 nhóm client/presentation tests
    scripts/       Chrome UI, library, Flashcard, completion E2E
  backend/
    app/           58 Python files; api/core/models/schemas/services/db
    migrations/    Alembic 0001 -> 0002 -> 0003
    tests/         25 test modules, 223 test cases được thu thập/chạy trong suite
    testing/       SQL safety, SQLite test adapters, HTTP budget TEST
    scripts/       preflight, audit, TEST server, smoke và upgrade TEST có cờ riêng
    storage/       PDF/summary/provenance của cấu hình ứng dụng, không nằm trong Git
    .test-artifacts/ PDF, SQL, JWT key, ledger, output riêng của tests
  mobile/          Flutter cũ, dự phòng; không phải entry của bản Expo
  flutter/         Flutter SDK bên thứ ba, Git ignore
  backups/         Backup cũ được ignore
  diagrams/        Sơ đồ system.md
  docs/            Đã thiếu trước audit; audit chỉ tạo báo cáo này
```

Đã rà cấu trúc, code ứng dụng, routes/services/models/schemas, migrations, scripts, tests và artifacts liên quan. Không coi `node_modules`, `.venv`, Flutter SDK, binaries/cache hoặc toàn bộ backup là source ứng dụng cần review từng dòng. Bản Flutter cũ không được chạy lại trong audit vì mục tiêu hiện hành là React Native.

### Phiên bản kiểm tra trên máy

| Thành phần | Phiên bản |
|---|---|
| Node / npm | 25.9.0 / 11.12.1 |
| Expo / Expo CLI | 58.1.0 / 58.1.22 |
| React / React Native | 19.3.0 / 0.88.1 |
| TypeScript | Khai báo ~6.0.3; typecheck đã chạy |
| Python | 3.10.9 |
| FastAPI / Uvicorn | 0.162.5 / 0.54.0 |
| SQLAlchemy / Alembic / psycopg | 2.0.58 / 1.20.1 / 3.3.9 |
| pgvector Python / extension PostgreSQL | 0.5.1 / 0.8.7 |
| google-genai | 2.33.0, được pin trong requirements |
| Pydantic / pypdf | 2.14.4 / 7.2.0 |
| PyJWT / Argon2 / pytest | 2.15.1 / 25.1.0 / 9.2.0 |

`requirements-lock.txt` có 54 package pin; đối chiếu với virtualenv không thấy package thiếu/lệch phiên bản. `pip check` không có dependency bị hỏng. Frontend có `package-lock.json`. Không có căn cứ kết luận cần đổi framework hay cài thêm UI library.

Luồng chính: Expo → FastAPI có JWT → PostgreSQL/pgvector; file PDF và summary/provenance nằm trong storage local. RAG: PDF text → chunks/page → document embedding → vector retrieval theo owner/scope → query embedding/Gemini → citations/history. Không dùng Firebase trong bản ứng dụng hiện hành.

## 3. Bảng kiểm tra chức năng

Mức độ hoàn thiện dùng đúng các trạng thái dưới đây; **phạm vi kiểm thử phải đọc cùng trạng thái**, không suy rộng từ backend/Web sang iPhone:

- **HOÀN THÀNH VÀ ĐÃ KIỂM THỬ**: các luồng đã chạy trong môi trường nêu trong bảng.
- **ĐÃ TRIỂN KHAI NHƯNG CHƯA KIỂM THỬ ĐẦU CUỐI**: còn thiếu provider/thiết bị/tích hợp thực tế.
- **CHƯA HOÀN THIỆN**: có phần triển khai nhưng thiếu hành vi yêu cầu.
- **CHƯA TRIỂN KHAI**: chưa có chức năng tương ứng.
- **BỊ TẮT BỞI CẤU HÌNH**: có code nhưng deployment hiện không cho dùng.

| Chức năng | File/module triển khai | Trạng thái code | Trạng thái API | Trạng thái giao diện | Kết quả kiểm thử | Mức độ hoàn thiện | Vấn đề còn tồn tại | Ưu tiên |
|---|---|---|---|---|---|---|---|---|
| Đăng ký/đăng nhập/đăng xuất/refresh | services/auth.py; core/security.py; AuthContext.tsx | Argon2id, JWT, hash refresh token, rotation/revoke | /auth/register, login, refresh, logout | Form và khôi phục phiên | PostgreSQL + local HTTP/Web đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ trong backend/Web/test | iPhone/SecureStore chưa có E2E mới; chưa có throttle | P1-06, P2-05 |
| Hồ sơ | api/auth.py:212; schemas/auth.py; ProfileScreen.tsx | Chỉ đổi display_name; forbid role/email/password/id | GET/PATCH /auth/me | Xem/sửa tên, lưu/loading/error | API + Web lưu/mở lại đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ trong backend/Web/test | Native chưa đo trực tiếp | P1-06 |
| CRUD môn học và ownership | api/subjects.py:26,50; SubjectsScreen/SubjectDetail | Unique, validation, owner, FK conflict | /subjects GET/POST; /{id} GET/PATCH/DELETE | Cards/form/empty/search/confirm | PostgreSQL + Web đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ trong backend/Web/test | Cấu hình IP có thể chặn thiết bị | P1-01 |
| Upload PDF/giới hạn/dedupe | api/documents.py:111; core/config.py | Content validation, 20 MiB/100 trang, SHA256+owner+môn UUID5 | POST /subjects/{id}/documents | DocumentPicker, progress/result | PDF thật qua pypdf và HTTP; case lỗi/dedupe đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ trong backend/Web/test | DocumentPicker iPhone chưa có E2E mới | P1-06 |
| Parse/chunk/status/pages | pdf_processing.py:14,50; text_chunking.py | Worker timeout, text/page chunks; scan -> failed có lý do | POST /documents/{id}/process; GET chunks | Ready/failed/processing, xem text | Unit + PostgreSQL đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ trong test | Chất lượng PDF tiếng Việt thực/chứa layout phức tạp chưa đánh giá toàn diện | P1-04 |
| Download/delete/file safety | api/documents.py:214,224; storage.py:22; pdfAccess.ts:6 | Owner/path check, no overwrite, bảo toàn lịch sử | File GET có JWT; delete trả 409 khi còn quan hệ | Web blob; native file cache/share | API/PostgreSQL/Web đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ ở API/Web; native chưa E2E | 1 file thiếu ở TEST; native mở/chia sẻ chưa đo | P1-02,06 |
| Trạng thái AI và khóa input | api/chat.py:29; ChatScreen.tsx:53,110,113,260 | aiReady/sourceReady/canAsk không bị bỏ qua | GET /chat/status có JWT | Empty/loading/off/indexing/disabled rõ | Unit + UI fixture đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ đối với điều kiện khóa | AI hiện false; không tự mở khóa | P1-03 |
| Gemini embedding/index | services/embeddings.py; gemini_provider.py; rag_chat.py:232 | 768, task type, normalization, missing batch, provenance | POST /documents/{id}/index | Chuẩn bị PDF, số chunk đã index | Mock/PostgreSQL mới đạt; Gemini thật đạt trong lịch sử | BỊ TẮT BỞI CẤU HÌNH ở ứng dụng hiện tại | App 0/20 embedding; TEST có 2 vector nhưng không tự thuộc tài khoản điện thoại | P1-02,03 |
| Hỏi theo PDF/môn, citations, history | rag_chat.py:154; vector_retrieval.py:63; conversation_history.py | Scope owner, top-k/cosine/context limit; save turn | /chat/ask; /chat/conversations và /{id} | Chọn nguồn, bubbles, nguồn trang, lịch sử | 3 PG RAG tests chạy đạt; Web mock đạt; Gemini thật lịch sử | ĐÃ TRIỂN KHAI NHƯNG CHƯA KIỂM THỬ ĐẦU CUỐI trên iPhone | AI off, source chưa index, native E2E thiếu | P1-03,06 |
| Thiếu căn cứ/prompt injection | rag_chat.py:35,99; test_rag_safety.py | PDF là dữ liệu không tin cậy; citation ID whitelist; fallback thiếu căn cứ | Không lưu lượt dở khi provider lỗi | Hiển thị phản hồi/error | Mock đạt; 1 câu thiếu căn cứ lịch sử đạt | ĐÃ TRIỂN KHAI NHƯNG CHƯA KIỂM THỬ ĐẦU CUỐI với bộ dữ liệu đối kháng thực | Chưa có red-team Gemini thực; ID hợp lệ không chứng minh mọi phát biểu đúng | P1-04 |
| Mở citation đến đúng trang | ChatScreen.tsx:254; QuizResultScreen.tsx:40; pdfAccess.ts | Chỉ truyền document ID, chưa truyền/định vị page | Metadata trang có trong response | Hiện trang nhưng mở màn chi tiết cả tài liệu | Đọc source xác nhận giới hạn | CHƯA HOÀN THIỆN | Chưa nhảy PDF/text tới đúng trang citation | P2-02 |
| Tóm tắt toàn PDF/khoảng trang/tài liệu dài/resume | document_summary.py:29,120,155; SummaryScreen.tsx | Toàn text theo trang, map/reduce, artifact private, failed/retry thủ công | documents/{id}/summaries; summaries/{id}/advance | Chọn range, duyệt số calls, pause/progress/read saved | Unit + PG + Web mock đạt | ĐÃ TRIỂN KHAI NHƯNG CHƯA KIỂM THỬ ĐẦU CUỐI với Gemini thật | AI off; guard 2e/1c không cho summary; storage local | P1-03,04 |
| AI Quiz 5/10/15, range, validate | quiz_learning.py:152; schemas/document_learning.py:88,98 | Đúng số câu, 4 options, index, duplicate, source checks | POST /documents/{id}/quiz-suggestions | Chọn số câu, review trước save | Unit/Web mock đạt | ĐÃ TRIỂN KHAI NHƯNG CHƯA KIỂM THỬ ĐẦU CUỐI với Gemini thật | PDF dài lấy mẫu, không full coverage; chưa live AI | P1-04 |
| Review/sửa/lưu/revision Quiz | QuizCreateScreen.tsx:60; quiz_learning.py:56 | Không auto-save AI; immutable revision | POST /quizzes; /{id}/revisions; GET author | Sửa prompt/options/correct answer, bỏ câu; không còn nút thêm thủ công | API/Web đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ trong test/Web | Khi AI off không tạo draft từ đầu qua UI; đây là thiết kế đã yêu cầu, lời hướng dẫn cũ cần sửa | P2-04 |
| Làm/chấm/lịch sử/idempotency/ôn sai | quiz_learning.py:106; QuizTake/Result/HistoryScreen | Chấm backend, revision check, snapshot JSONB, request ID | quiz exam/submissions; quiz-results | Làm/nộp/điểm/sai/bỏ trống/luyện lại | PostgreSQL/local/Web đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ trong backend/Web/test | Native chưa xác minh; kết quả legacy thiếu snapshot không tự đoán đáp án | P1-06 |
| Thống kê theo môn | quiz_statistics.py:9; StatisticsScreen.tsx | Aggregate điểm đã lưu, owner filter, empty=null | GET /quiz-statistics | Tổng đúng/sai, từng môn | PG/API/Web đạt | HOÀN THÀNH VÀ ĐÃ KIỂM THỬ trong test/Web | App/TEST hiện chưa có bài Quiz lưu sẵn để demo | P1-06 |
| Flashcard và lịch ôn/lịch sử/điểm yếu | models/flashcards.py; services/flashcards.py; spaced_repetition.py | Một bộ model chuẩn, topic/chunk/page/version/idempotency | /flashcards có feature gate | Đã có deck/editor/review/history/weakness; hiển thị đang hoàn thiện khi off | Unit/SQLite đạt; 4 PG tests SKIPPED | BỊ TẮT BỞI CẤU HÌNH | Thiếu 0002 trên cả app và TEST | P1-05 |
| Kế hoạch/tuần/tháng/tasks/progress | models/study_plans.py; study_scheduler/recommendations; features/study | Quy tắc giải thích được, timezone, capacity, version/history | /study có feature gate | Dashboard/form/calendar/task detail | Unit/SQLite đạt; 2 PG tests SKIPPED | BỊ TẮT BỞI CẤU HÌNH | Thiếu 0003, phụ thuộc 0002; chưa phải AI planner | P1-05 |
| OCR PDF scan | pdf_processing.py:14 | Chỉ báo không có text | Upload/process trả trạng thái/lỗi phù hợp | Có thông báo cần OCR | Case không text đã test | CHƯA TRIỂN KHAI phần OCR | Không nhận diện chữ từ ảnh scan | P3-02 |
| Quiz analytics theo topic | models/study.py:274; learning_statistics.py | QuizQuestion chưa có topic; không tự gán nhãn | Theo môn/tài liệu/trang hiện có | Không tạo thống kê topic giả | Source và tests giới hạn dữ liệu | CHƯA TRIỂN KHAI phần topic Quiz | Flashcard.topic có, không đồng nghĩa Quiz có topic | P3-03 |

## 4. Frontend review

### Routes, navigation và tương tác

- Entry hiện hành là `expo-router/entry`, không phải App.tsx/index.ts scaffold. Năm tabs: Trang chủ, Môn học, Tài liệu, AI Chat, Ôn tập. Tab Flashcard/Study được ẩn khỏi navigation chính nhưng giữ deep links.
- Đã chạy 10 deep links Flashcard/Study ở trạng thái disabled: vẫn vào màn phù hợp, không mất route và không đưa chữ migration/schema/database ra thông báo sinh viên trong fixture test.
- Home có onboarding khi chưa có dữ liệu, recent subjects/documents/conversations từ API; không dùng sample để làm số liệu hoạt động thật.
- Forms có loading/disabled/error; API errors được xử lý. Có validation ở frontend nhưng backend vẫn là nguồn xác thực cuối cùng.
- UI Browser test ở 320/390/1440 px đạt kiểm tra tràn ngang; đã xem ảnh Chat mobile và Home desktop. Chữ/card/tab rõ, composer không bị kéo giãn toàn màn hình web. Dữ liệu trong ảnh gắn nhãn fixture, không coi là nội dung Gemini thật.
- Source dùng SafeAreaView và KeyboardAvoidingView cho iOS. **Bàn phím, safe area thật, chọn/chia sẻ PDF, SecureStore và thao tác trên iPhone chưa được kiểm thử trực tiếp trong audit.** Viewport Chrome giống điện thoại không thay thế iOS native.

### API URL và lỗi cấu hình

`mobile-rn/src/services/api.ts:29` dùng EXPO_PUBLIC_API_URL trên Android/iOS, EXPO_PUBLIC_WEB_API_URL trên Web.

- File frontend `.env` hiện vẫn có host **192.168.1.17**, port **8000** cho native.
- Wi-Fi PC hiện là **192.168.1.5**, khác cả `.17` và IP `.4` từng dùng ngày 02/12.
- Web URL `localhost:8000` chỉ hợp lệ khi backend đó đang chạy trên PC.
- Đầu audit không có dịch vụ ở 8000/18000/8081 trả lời health/status. Không có bundle Metro live để xác nhận cache hiện trên iPhone. Các bundle xuất trong audit cố ý dùng URL local fixture cho test, **không phải bản publish/Expo Go thật**.
- Cấu hình đã override trong Metro ngày 02/12 không tồn tại tự động qua terminal mới; cần xác minh URL trong process/bundle mỗi lần demo.

### Expo/native dependencies

`expo install --check` online trả exit 1:

| Package | Installed | Expo đề nghị |
|---|---|---|
| expo | 58.1.0 | ~58.1.1 |
| expo-file-system | 58.0.15 | ~58.0.16 |
| expo-router | 58.0.33 | ~58.0.34 |

Các export/typecheck vẫn PASS; không kết luận ba lệch patch này đã gây crash. Cần cập nhật có kiểm thử trong lượt sửa được phép, không tự chạy --fix trong audit. Tham chiếu [SDK 58 chính thức](https://docs.expo.dev/versions/v58.0.0/). Phiên bản Expo Go thực trên iPhone hiện chưa đọc được; yêu cầu nó hỗ trợ SDK 58, không khẳng định app store/native runtime đã được xác minh hôm nay.

### Citation và nội dung hướng dẫn

- Chat citation hiện tên PDF + khoảng trang; click chỉ route document ID. Quiz result cũng vậy. Summary chỉ hiện trang và nút mở PDF chung. Chưa có jump-to-page ở pdfAccess hoặc DocumentDetail.
- `DocumentDetailScreen.tsx:76` vẫn nói có thể tạo Quiz thủ công khi AI tắt, nhưng Creator hiện đã ẩn nút thêm thủ công và chỉ sinh draft mới qua AI. API thủ công không mất; hướng dẫn UI không còn khớp luồng mới.
- `src/data/sample.ts`, App.tsx và index.ts scaffold không được entry Router hiện tại dùng; không thấy sample import trong các màn hoạt động. Không đủ cơ sở gọi mọi package ít import trực tiếp là dư thừa vì Expo Router có dependencies gián tiếp.

## 5. Backend review

### API inventory và contracts

OpenAPI của app factory có **55 paths, 71 operations**. Có 65 operations khai báo JWT security; 6 public operations là 4 auth endpoints và 2 health endpoints. Refresh/logout yêu cầu refresh token dù không dùng access JWT; đây không phải lỗ hổng unauth chỉ vì OpenAPI security=false.

| Nhóm | Endpoints đã đối chiếu với frontend/source |
|---|---|
| Auth | POST /auth/register, /login, /refresh, /logout; GET/PATCH /auth/me |
| Subjects | GET/POST /subjects; GET/PATCH/DELETE /subjects/{id} |
| PDF | GET /library/overview; GET /documents; GET/POST /subjects/{id}/documents; GET/DELETE /documents/{id}; POST process; GET chunks/file |
| Chat | GET /chat/status, /chat/conversations, /chat/conversations/{id}; POST /chat/ask; POST /documents/{id}/index |
| Summary | POST/GET /documents/{id}/summaries; GET /summaries/{id}; POST /summaries/{id}/advance |
| Quiz | GET/POST /quizzes; GET exam/author; POST revisions/submissions; GET /quiz-results và /{id}; GET /quiz-statistics |
| Flashcard | GET status; deck/card CRUD, list cards, POST reviews, GET reviews, POST suggestions, GET weaknesses |
| Study | GET status/dashboard; plan CRUD/reschedule; tasks/calendar/suggestions/sessions; task GET/progress; GET /study/quizzes/{id} |
| TEST guard riêng | /test/gemini-budget có JWT; /test/synthetic.pdf chỉ bytes giả lập đã xác minh; không nằm trong app production factory |

OpenAPI đầy đủ có request/response schemas được lưu cùng artifact audit, không chứa secrets. Frontend API clients khớp paths/methods trọng yếu; TypeScript/client tests/browser integration không phát hiện lỗi contract trong các luồng đã chạy. Không khẳng định đã tương tác mọi operation trên thiết bị thật.

### Xác thực, ownership và validation

- Argon2id; password là SecretStr trong schema, không lưu plaintext. Email CITEXT+unique; test email trùng khác hoa/thường đạt trên PG.
- JWT có exp/iat/sub/type/issuer/audience/jti, thuật toán HS256 cố định; refresh token opaque chỉ lưu SHA256, rotation/revoke có row lock. Native lưu refresh trong SecureStore, không AsyncStorage. Web dùng HttpOnly SameSite cookie, secure theo HTTPS và Origin whitelist cho cookie/auth.
- Profile chỉ cho display_name, không mass-assign role/password/email. Dữ liệu riêng tư dùng JWT và owner checks; composite FKs bảo vệ quan hệ owner ở nhiều bảng.
- PDF không tin filename/MIME; kiểm header/parser/size/page; storage UUID/hash và path validation; no overwrite. Xóa PDF/môn đang có lịch sử/quan hệ trả 409 thay vì tự xóa kết quả học tập.
- Quiz chỉ nhận answers/revision/request ID, không nhận điểm từ client; snapshot chứa prompt/options/correct/explanation/source tại lúc nộp, retry cùng payload trả cùng kết quả. Revision đổi trả 409.
- Error handlers trả thông báo rút gọn, không đưa input nhạy cảm/SQL traceback ra response. Mã 401/403/404/409/413/415/422/429/503/504 có xử lý theo trường hợp, không gom mọi lỗi thành thành công.

### Giới hạn và điểm cần chú ý

- PDF parser chạy process ngắn có timeout và giới hạn text/decompression; upload/chunk có giới hạn.
- RAG top-k/context/threshold và batch embedding giới hạn theo request; Gemini không retry tự động. Summary advance một provider call/bước, UI chạy hữu hạn sau xác nhận, không tự retry khi lỗi.
- HTTP budget 2e/1c lưu cục bộ và chỉ áp dụng runner TEST có cờ guard; không coi nó là rate limiting toàn production.
- Không thấy throttle/login lockout/per-user request rate limit trong app hoặc middleware hiện tại. Đây là mục P2 trước khi mở dịch vụ công khai; không kết luận đã có brute-force exploit hay lộ dữ liệu.
- Summary artifacts và embedding identity manifests phụ thuộc storage local. Có atomic writes/locks nhưng stale lock sau crash cần kiểm tra thủ công; không có distributed worker/automatic recovery được chứng minh.

## 6. Database review

Các query audit ứng dụng và TEST dùng SET TRANSACTION READ ONLY, không trả URL, tên role, email người dùng, password, token hoặc nội dung PDF.

| Chỉ số | Database ứng dụng | TEST |
|---|---:|---:|
| Revision | 20261127_0001 | 20261127_0001 |
| Bảng nghiệp vụ | 10 | 10 |
| Users / subjects | 1 / 1 | 2 / 2 |
| Documents / chunks | 1 / 20 | 2 / 22 |
| Vector đã lưu | 0 | 2, đều 768 chiều |
| Conversations / messages | 0 / 0 | 2 / 6 |
| Quizzes/questions/results | 0 / 0 / 0 | 0 / 0 / 0 |
| PDF status ready | 1 | 2 |
| File tồn tại / thiếu / unsafe path | 1 / 0 / 0 | 1 / 1 / 0 |
| pgvector extension | 0.8.7 | 0.8.7 |

Số lượng là snapshot đọc trong audit, không phải số liệu tiến độ sinh viên. Nội dung 6 messages không được in hoặc dùng để khẳng định có thêm bài iPhone thành công. Tests PostgreSQL rollback; không giữ dữ liệu fixture như kết quả học tập thật.

### Models và migrations

- ORM có 16 bảng, dùng một bộ Flashcard model chuẩn tại models/flashcards.py; không thấy hai hệ Flashcard song song trong study.py.
- So sánh columns/type/nullability của 10 bảng hiện hữu với ORM: **không thấy sai khác**. Đã inspect PK/FK/check/unique metadata; đây không thay thế việc áp dụng/kiểm thử migrations chưa triển khai.
- Sáu bảng ORM chưa có: flashcard_decks, flashcards, flashcard_reviews, study_plans, study_tasks, study_sessions. Đây là schema pending có feature gates, không phải xác nhận database bị hỏng.
- Chuỗi đúng: `20261127_0001` → `20261130_0002` → `20261130_0003 (head)`. Đã chạy heads/history, không upgrade/current/downgrade tác động dữ liệu.
- 0002 và 0003 chưa áp dụng ở cả hai target; downgrade của chúng bị chặn để bảo vệ lịch sử. Không bật feature flags khi schema còn thiếu.
- SHA256 ba file migration giữ nguyên so với bằng chứng trước: 0001 bắt đầu ECC02009; 0002 F5037925; 0003 07AF79AC.

### Storage và vector

Cột embedding là vector không cố định dimension. Probe SELECT vector 768/cosine self-distance thành công trên cả hai target, không lưu vector probe. App kiểm dimension/norm/provenance trước truy xuất để tránh trộn model.

TEST branch sao chép metadata không sao chép file trong storage local. Một document ready trong TEST thiếu file; file tương ứng trong cấu hình ứng dụng vẫn tồn tại. Không xóa/reset bản ghi hoặc copy PDF riêng tư để che vấn đề này. Cần upload PDF giả lập mới bằng tài khoản TEST của iPhone.

## 7. Gemini/RAG review

### Hiện tại, ngày audit

AI_ENABLED=false; provider gemini; configured=true chỉ chứng minh có key cấu hình, không xác minh key còn hợp lệ/quota/billing. Chat model cấu hình gemini-3.5-flash-lite, embedding gemini-embedding-001, 768 chiều. Flashcard, planner, Flashcard AI đều false.

Ledger hiện tại trước và sau audit: initialized=true, used embedding=0/chat=0, limits=2/1, halted=false. **Không reset ledger, không gọi provider để kiểm tra quota.** Ngân sách còn nguyên không đồng nghĩa được tự dùng trong lượt audit đã cấm AI.

AI gate frontend đúng về logic:

```text
aiReady = enabled && configured && !status.error
needsIndexing = tồn tại PDF ready có chunk_count > embedded_chunk_count
sourceReady = có PDF ready có text && !needsIndexing && không lỗi/tải danh sách môn
canAsk = aiReady && (history đã mở nếu tiếp tục hội thoại, hoặc sourceReady nếu hỏi mới)
```

Ô nhập/Gửi/gợi ý khóa khi điều kiện chưa đạt; không phải chỉ cần chọn tên môn. API cũng kiểm tra scope/owner/embedding đầy đủ/dimension/model; có thể trả 409 trước khi đến provider gate 503.

### Bằng chứng thật trong lịch sử, không phải lần chạy mới

Artifact còn tồn tại: `backend/.test-artifacts/live-rag-1facdbfd04f24186bf0b0308cf44d1ee/result.json`, UTC 01/12 18:33 tương ứng **02/12/2026 UTC+7**.

- PDF giả lập hai trang: 2/2 chunks có embedding 768 và truy xuất PG thật.
- 3 embedding + 2 chat, năm HTTP status 200, không retry, đúng hai model cấu hình.
- Câu hỏi mã phòng trả ORCHID-824, citation trang 2 của tài liệu giả lập.
- Câu hỏi học phí trả thiếu thông tin và citations rỗng ở response cuối của ứng dụng.
- Lịch sử được kiểm tra; test server đã dừng/AI tắt sau thử.

Đây là bằng chứng backend/provider kết nối và RAG với một fixture, **không phải chất lượng mọi PDF tiếng Việt hoặc thao tác iPhone**. Bằng chứng của phiên 2e/1c sau đó cho thấy người dùng đang upload, chưa có câu trả lời iPhone; ledger hiện vẫn 0/0. Không suy diễn native PASS từ các messages đang tồn tại ở TEST.

### Grounding và prompt injection

System prompt chỉ dùng nguồn/context, coi text PDF không đáng tin. Citation bị đối chiếu ID với retrieved chunks; tên/trang lấy lại từ DB, ID giả hoặc thiếu citation chuyển sang fallback. SQL lọc owner ở document và chunk, scope môn/PDF, cosine threshold và context budget. Query dùng RETRIEVAL_QUERY, document dùng RETRIEVAL_DOCUMENT.

Mock tests xác nhận các guard này. Chúng không chứng minh phòng thủ tuyệt đối trước mọi prompt injection; một citation ID hợp lệ cũng chưa đủ xác minh mọi mệnh đề trong câu trả lời. Cần bộ PDF/câu hỏi kiểm tra thật, có đáp án kỳ vọng, negative cases và kiểm tra trang trước bảo vệ.

## 8. Kết quả kiểm thử thực tế và lệnh

### Backend — chạy sau preflight

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -rs
```

Preflight PASS rồi mới chạy pytest. Biến opt-in đặt trong shell kiểm thử, không sửa Windows/.env lâu dài.

Kết quả **217 passed, 6 skipped in 140.46s**, exit 0. Tổng 223 test cases. So với 199/24 trước, cùng tổng 223, thêm 18 case PostgreSQL đã chạy đạt; không giả định có thêm 18 chức năng mới.

Sáu SKIPPED được báo đầy đủ:

| File/vị trí | Số case | Lý do |
|---|---:|---|
| tests/test_neon_flashcards.py:86,147,187,231 | 4 | TEST chưa có migration Flashcard 0002 |
| tests/test_neon_study_plans.py:39,59 | 2 | TEST chưa có migration Study plans 0003 |

Ba tests/test_neon_rag.py được thực thi trong suite và không nằm trong danh sách skip: PostgreSQL/pgvector thật, **AI mock**, transaction rollback. Các test Gemini adapter/budget cũng dùng mock transport, không gọi Google.

Các lệnh bổ sung đã chạy: `python --version`, `python -m pip check`, `python -m compileall -q app scripts testing`, `python -m alembic heads`, `python -m alembic history`, `python scripts/run_test_backend.py --gemini-budget-status`. Không chạy migration.

Log đầy đủ: `backend/.test-artifacts/audit-20261206-1796558782987/backend-tests.log`; OpenAPI: cùng thư mục `openapi.json`.

### Frontend và exports

```powershell
cd D:\DACN2\mobile-rn
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npx.cmd expo install --check
```

27 PASS = API 5 + Flashcard client 5 + study client 5 + document-learning client 7 + presentation 5. Không FAIL/SKIPPED. Typecheck/lint exit 0. **Dependency check exit 1**, danh sách ba package cần patch ở phần 4; không che lỗi này vì bundle thành công.

Export test dùng EXPO_OFFLINE=1, URL API local test, không publish:

```powershell
$env:EXPO_PUBLIC_API_URL='http://127.0.0.1:18115'
$env:EXPO_PUBLIC_WEB_API_URL='http://127.0.0.1:18115'
npx.cmd expo export --platform web --platform android --platform ios --output-dir dist/completion-e2e
```

Web 892 modules, Android 1228, iOS 1235; đều PASS. Chỉ xuất JS/Hermes bundles/assets; không ký/build cài APK/IPA, không chứng minh native module trên máy thật.

### Browser E2E mới

1. `npm.cmd run test:completion:web`: Chrome 390 px → **FastAPI/JWT/Argon2/SQLAlchemy/file thật** → SQLite riêng; AI và vector-distance adapter mock. PASS các bước register/restore, subject, DocumentPicker/parse PDF, index/mock Chat/citation, complete summary, AI Quiz/review/save, take/submit/server grade/wrong review, statistics, profile. Artifact: `backend/.test-artifacts/completion-aa2c7d00-e157-4945-a49b-1e35e77ed063/result.json` và screenshots.
2. Export Web riêng vào dist/ui-review với API `http://127.0.0.1:18111/api`, rồi `npm.cmd run test:ui:web`: PASS các trạng thái empty/AI off/indexing, chat/source, loading/error/retry, responsive và 10 deep links disabled. Artifact: `mobile-rn/.expo/ui-review/70e27183-6fb9-4135-937f-231858c42b30/result.json`.

Các server/browser do script tạo đã được đóng; không dùng TEST Neon hay Gemini cho hai bài browser này. Một bài browser có nhiều checks nhưng không cộng chúng tùy ý vào số pytest/unit tests.

### Health thực tế

Đầu audit, các dịch vụ phát triển 8000/18000/8081 không trả lời probe; đây là trạng thái chưa khởi động, không phải kết luận API code hỏng.

Đã khởi động tạm `run_test_backend.py --host 127.0.0.1 --port 18000` với AI/Flashcard/planner false; chỉ gửi GET. `/health`, `/health/db`, `/docs`, `/openapi.json`: HTTP 200. `/auth/me`, `/chat/status` không JWT: HTTP 401. Server tạm đã dừng sau kiểm tra. Chưa có probe từ iPhone ngày audit.

## 9. Chức năng chưa hoàn thành/chưa kiểm chứng

1. RAG trực tiếp trên iPhone: chưa có bằng chứng login/upload/index/Gửi/citation/history hoàn chỉnh bằng cùng tài khoản.
2. Tóm tắt và Quiz với Gemini thật: chưa kiểm thử; chỉ có mock/PG/Web pipeline.
3. Dữ liệu/AI demo hiện không sẵn sàng: AI off, native URL lỗi thời, PDF TEST cũ thiếu file, app chưa có embedding.
4. Flashcard/planner: code và UI đã triển khai nhưng deployment/migration chưa hoàn tất, PG cases còn skip.
5. Jump-to-page từ citation chưa triển khai; hiện chỉ mở đúng tài liệu.
6. OCR và Quiz topic analytics chưa triển khai; không coi thông báo lỗi scan hoặc nhóm theo trang là hai chức năng này.
7. Native keyboard/safe area/DocumentPicker/share PDF/SecureStore, mạng yếu và khôi phục phiên trên thiết bị chưa có bằng chứng đầy đủ.

## 10. Lỗi cần sửa và đối chiếu lịch sử

### Đối chiếu

| Thông tin trước | Bằng chứng mới ngày 06/12 |
|---|---|
| 199 PASS/24 SKIPPED | 217 PASS/6 SKIPPED sau TEST preflight; cùng tổng 223 |
| 3 PG RAG tests PASS | Được chạy lại trong suite, không bị skip |
| Gemini/RAG thật từng PASS | Artifact live còn, đã đối chiếu; không gọi lại hôm nay |
| iPhone mở app/health TEST được | Là bằng chứng do người dùng xác nhận trước; không có native E2E mới |
| Chat AI iPhone chưa PASS | Vẫn chưa có bằng chứng đủ để thay đổi kết luận |
| Ledger còn 2e/1c | Đã đọc lại: used 0/0, không mặc định từ lịch sử và không reset |
| IP PC từng 192.168.1.4 | Hiện 192.168.1.5; frontend file vẫn .17:8000 |
| Dependency check từng đạt | Hiện online check yêu cầu ba patch updates và trả exit 1 |

### Tài liệu thiếu

Workspace đầu audit không có docs. Git ghi nhận 33 file docs tracked bị xóa; các báo cáo untracked trước đây cũng không còn trên filesystem. README có 22 link docs tương đối và cả 22 đều thiếu tại thời điểm kiểm tra. Các file được yêu cầu như STUDYAI_COMPLETION_2026_12_01.md, STUDYAI_DEMO_2026_12_01.md, EXPO_GO_DEVICE_DIAGNOSTIC.md không được tự khôi phục.

Đã đọc phiên bản HEAD của báo cáo completion và Gemini smoke để đối chiếu, cùng artifact live/browser còn lại. Không tìm thấy STUDYAI_RAG_REAL_TEST.md trong workspace; không giả định file này đã tồn tại. Báo cáo hiện tại là file docs duy nhất chủ động tạo trong audit.

Backend README còn hướng dẫn migration đầu tiên bằng `alembic upgrade head`, trong khi head nay đã gồm 0002/0003; điều kiện áp dụng và các link review đã lỗi thời/thiếu. Không thực thi lệnh đó. Khi sửa tài liệu cần phân biệt lệnh kiểm tra, TEST upgrade đã duyệt và production upgrade được duyệt riêng.

## 11. Checklist demo iPhone và điều kiện bảo vệ

| Thứ tự | Thao tác cần demo | Bằng chứng hiện có | Còn phải xác nhận |
|---|---|---|---|
| 1 | Chạy backend TEST AI-off và Metro đúng IP/cổng | Startup/health trên PC đạt; iPhone từng đạt health | GET health từ iPhone với IP hiện tại .5 |
| 2 | Đăng ký/đăng nhập/đăng xuất/mở lại | PG/API/Web đạt | Native JWT/refresh/SecureStore cùng tài khoản |
| 3 | Tạo/sửa môn | PG/Web đạt | Thao tác iPhone |
| 4 | Chọn/upload PDF giả lập mới | Parser/API/Web đạt | Files/DocumentPicker iPhone, file tồn tại TEST và owner đúng |
| 5 | Mở PDF và xem text/pages | Protected API/Web đạt | Native share/open PDF |
| 6 | Bật phiên AI TEST có guard sau khi được phép | Guard đã kiểm thử, ledger còn 2/1 | Không tự bật trong audit; check AI status bằng phiên thiết bị |
| 7 | Index một PDF nhỏ | Backend Gemini lịch sử đạt | 2/2 chunks trên đúng PDF của tài khoản iPhone |
| 8 | Hỏi một câu, thấy ORCHID-824/citation trang 2 | Backend live lịch sử + Web mock đạt | UI iPhone và lịch sử thực của tài khoản |
| 9 | Tóm tắt toàn/range | PG/Web mock đạt | Ngân sách/guard riêng và Gemini thật, kiểm tra nội dung/trang |
| 10 | AI Quiz → duyệt → làm → nộp → điểm → ôn sai | PG/Web mock đạt | Gemini Quiz thật và native flow |
| 11 | Thống kê theo môn | API/Web đạt | Dữ liệu bài đã nộp của tài khoản thiết bị |
| 12 | Flashcard/lộ trình nếu thuộc phạm vi bảo vệ | Unit/SQLite có; deployment off | Duyệt migrations TEST trước, 6 PG tests PASS, rồi quyết định production riêng |

Auth/môn/PDF/Quiz đã lưu/grade/history/statistics chạy được khi AI tắt nhưng vẫn cần backend/database qua mạng; không phải offline app hoàn chỉnh. Chat/index/summary/AI Quiz cần Internet và provider được bật. Flashcard/planner thủ công không cần AI nhưng cần schema/flags phù hợp. Guard 2 embedding+1 chat hiện tại chỉ cho một câu hỏi trên fixture; **không dùng nó để demo cả summary/Quiz hoặc xóa ledger để có thêm quota**.

Lệnh chuẩn bị kết nối, không bật AI, chỉ khi TEST preflight đạt:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py
if ($LASTEXITCODE -ne 0) { throw 'TEST preflight failed. Stop.' }
$env:AI_ENABLED='false'
$env:FLASHCARDS_ENABLED='false'
$env:STUDY_PLANS_ENABLED='false'
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000 --gemini-budget-2e-1c
```

Terminal frontend, IPv4 tại thời điểm audit là .5; kiểm tra lại ipconfig trước dùng:

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://192.168.1.5:18000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:18000'
npx.cmd expo start --go --lan --clear --port 8081
```

Không chạy các bước AI thật hoặc migration trong audit. Có thể chuẩn bị login/upload với AI off; phần gửi AI chỉ thực hiện theo phạm vi được duyệt riêng. Không dùng database ứng dụng làm nơi ghi fixture.

## 12. Danh sách ưu tiên P0–P3

Mỗi ID là một đơn vị đếm, không đếm lại cùng vấn đề ở nhiều phần. P1 gồm khoảng trống demo/xác minh và cấu hình bị tắt có chủ đích, không coi tất cả là bug code.

### P0 — 0 lỗi đã xác nhận

Không tìm thấy lỗi mất dữ liệu, truy cập chéo tài khoản hoặc crash toàn bộ được tái hiện trong tests đã chạy. Không đồng nghĩa đã chứng minh an toàn tuyệt đối hoặc kiểm thử bảo mật xâm nhập đầy đủ.

### P1 — 6 vấn đề cần giải quyết trước demo toàn bộ

| ID | Nguyên nhân/bằng chứng | File/vị trí | Khắc phục cụ thể | Phụ thuộc | Kiểm thử sau sửa |
|---|---|---|---|---|---|
| P1-01 | Native URL mặc định .17:8000, PC nay .5; process override cũ không tự tồn tại | mobile-rn/.env (không trích secrets); services/api.ts:29 | Dùng cấu hình TEST đúng IP/cổng, restart Metro; phân biệt profile Web/native/test | Backend TEST listen LAN, Wi-Fi/firewall | Inspect iOS manifest/bundle đúng .5:18000, health từ điện thoại, login/list subjects |
| P1-02 | TEST có 1 document ready nhưng thiếu file; branch clone chỉ có metadata | scripts/run_test_backend.py storage TEST; api/documents.py:214 | Upload PDF giả lập mới bằng tài khoản thiết bị; xác minh file/chunks/owner, không copy/xóa PDF riêng tư | Preflight TEST, đăng nhập đúng tài khoản | File GET200, page_count2, chunks đúng, index/citation trên cùng document |
| P1-03 | AI off; app 0/20 embeddings; guard TEST chỉ RAG fixture | core/config.py:26; rag_chat.py:232; testing/gemini_budget.py:102 | Chuẩn bị AI-off trước, sau đó bật process TEST trong phạm vi đã duyệt; đủ embedding trước hỏi; không bỏ canAsk | P1-01/02, quyền gửi dữ liệu/model/quota | status enabled/configured bằng JWT thiết bị, đủ embeddings, câu hỏi duy nhất và counter <=2/1 |
| P1-04 | Chưa có bằng chứng Gemini thật cho summary/Quiz và bộ PDF tiếng Việt | document_summary.py:120,155; quiz_learning.py:152 | Lập bộ PDF/câu hỏi đáp án chuẩn, budgets riêng; kiểm map/reduce/range/JSON/nguồn; không giả mock là AI thật | Quyền gọi AI mới, TEST/data hợp lệ; guard hiện không cho summary/Quiz | Live tests có nội dung/trang đối chiếu, timeout/quota không retry, Quiz review/grade/history |
| P1-05 | Thiếu 0002/0003 trên app và TEST, flags false; 6 PG tests skip | migrations/versions/0002,0003; api feature_user | Review migration, xin phép rồi áp dụng TEST theo dependency; chỉ đề nghị production sau khi TEST đạt | Không sửa 0001; không tự bật feature flag | 4 Flashcard +2 planner PG tests PASS, constraints/ownership, dữ liệu cũ giữ nguyên |
| P1-06 | Native E2E chưa có chứng cứ đủ cho chuỗi demo đầy đủ | ChatScreen.tsx:53,110,113,260; auth-storage.ts; pdfAccess.ts:6 | Chạy checklist thiết bị thật, ghi version/ảnh/log không secrets; xác minh cùng tài khoản/file/nguồn | P1-01/02/03; P1-04 nếu demo cả summary/Quiz | Login/restore/upload/open/index/Gửi/citation/history/grade từ iPhone, không thay bằng browser mocks |

### P2 — 5 lỗi/trở ngại chất lượng

| ID | Nguyên nhân/bằng chứng | File/vị trí | Khắc phục cụ thể | Phụ thuộc | Kiểm thử sau sửa |
|---|---|---|---|---|---|
| P2-01 | expo install --check exit1, ba patch versions lệch | mobile-rn/package.json/package-lock.json | Duyệt cập nhật SDK-compatible bằng Expo CLI, không đổi framework hoặc cài global tùy ý | Lượt sửa source được phép | install --check exit0; tests/TSC/lint/export và native regression |
| P2-02 | Citation không truyền/định vị trang | ChatScreen.tsx:254; QuizResultScreen.tsx:40; pdfAccess.ts:6 | Truyền page/chunk và focus text trang tương ứng hoặc viewer hỗ trợ initial page; giữ JWT, không token URL | Chọn phương án native viewer/text focus phù hợp | Citation trang2 mở đúng tài liệu và nội dung trang2 trên Web/iPhone |
| P2-03 | 33 docs tracked mất, 22 README links hỏng; migration guide stale | README.md; backend/README.md: migration section; docs/ | Review thay đổi/xác nhận khôi phục hoặc viết lại docs cần thiết; sửa links và command/test-vs-production scope | Không tự ghi đè thay đổi người dùng; review migration docs | Link check, chạy đúng startup/preflight từ máy sạch, không vô tình upgrade production |
| P2-04 | UI nói tạo Quiz thủ công khi AI off nhưng nút thêm đã ẩn | DocumentDetailScreen.tsx:76; QuizCreateScreen.tsx:60,75 | Đổi lời hướng dẫn đúng luồng AI hoặc nêu chỉ chỉnh sửa draft đã có; không xóa API cũ | Giữ quyết định sản phẩm AI-first | Empty/AI-off không hướng tới thao tác không có; draft cũ vẫn sửa/lưu được |
| P2-05 | Không thấy throttle per-user/IP cho auth và API tốn tài nguyên | api/auth.py:28; main.py; services/ai_provider.py | Thêm rate limiting có thiết kế, đăng nhập thất bại/quota; tách TEST budget khỏi production policy | Quyết định triển khai/proxy/store, không tự khóa tài khoản hiện có | Burst requests, 429/Retry-After thích hợp, JWT/refresh và người dùng hợp lệ không bị phá |

### P3 — 3 cải tiến không bắt buộc trước demo phạm vi hiện tại

| ID | Nguyên nhân/bằng chứng | File/vị trí | Khắc phục cụ thể | Phụ thuộc | Kiểm thử sau sửa |
|---|---|---|---|---|---|
| P3-01 | Scaffold App.tsx/index.ts, sample.ts và Flutter dự phòng có thể gây chạy nhầm | mobile-rn/App.tsx; index.ts; src/data/sample.ts; README | Ghi rõ entry hiện hành, archive/loại file dư sau review; không xóa SDK hoặc backup tự động | Xác nhận cần giữ bản cũ | Router entry/deep links giữ nguyên, không hiện dữ liệu mẫu trong app thật |
| P3-02 | Không có OCR | services/pdf_processing.py:14 | Nếu mở rộng phạm vi, thêm OCR job/giới hạn/quyền dữ liệu; hiện giữ thông báo scan rõ ràng | Quyết định tài nguyên/privacy/cost | PDF scan có text/page mapping, timeout/size/owner/error tests |
| P3-03 | QuizQuestion không có topic | models/study.py:274; learning_statistics.py | Nếu cần, thiết kế nguồn topic + migration mới được duyệt; không tự suy đoán topic từ số trang | Quyết định schema/mapping và dữ liệu đủ | Migrate trên TEST, topic stats thật, legacy/no-topic hiển thị đúng |

## 13. Kết luận: đã đủ điều kiện bảo vệ đồ án chưa?

**Chưa thể xác nhận đủ điều kiện demo/bảo vệ toàn bộ ứng dụng theo mục tiêu hiện tại.** Không có P0 được tái hiện và phần nền tảng có bằng chứng tốt, nhưng các P1 vẫn ngăn việc khẳng định một buổi demo đầy đủ, đặc biệt AI thật trên iPhone, summary/Quiz thật và hai tính năng chưa triển khai schema.

Thứ tự nhanh nhất để hoàn thiện: **P1-01 → P1-02 → P1-03 → P1-06**, chốt một luồng Chat iPhone thật trước; tiếp theo **P1-04** cho summary/Quiz. Xử lý **P2-01/P2-03** song song trước khi chốt bản demo. Nếu Flashcard/Lộ trình nằm trong tiêu chí bảo vệ, **P1-05 bắt buộc**; nếu chưa triển khai, phải công bố chúng đang phát triển và thu hẹp phạm vi demo trung thực.

Không cần viết lại framework hoặc bật AI lâu dài để giải quyết các bước này. Không nên dùng các con số PASS, mock screenshots hoặc kết quả ngày 02/12 để thay thế bằng chứng thiết bị/provider còn thiếu. Audit đã dừng các tiến trình kiểm thử do mình tạo; cấu hình AI false và ledger 0/0 được giữ nguyên.
