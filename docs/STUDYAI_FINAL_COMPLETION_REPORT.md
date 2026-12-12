# StudyAI — Báo cáo hoàn thiện và chuẩn bị demo

Ngày kiểm tra: **06/12/2026**. Workspace: `D:\DACN2`.

**Bản cập nhật tiếp theo:** xem [báo cáo ba chức năng AI](STUDYAI_3_AI_FEATURES_COMPLETION.md) để có kết quả mới **221 backend PASS/6 SKIPPED, 34 frontend PASS**, sửa Summary checkpoint/Chat recovery/Quiz editor và blocker xác minh account/PDF trên iPhone. Các số liệu ở phần lịch sử dưới đây phản ánh lượt kiểm tra trước.

**Cập nhật mới nhất 06/12/2026:** preflight TEST đã **PASS** khi kiểm tra lại sau phản ánh chưa chat được. Schema `20261127_0001`, 10 bảng, Flashcard/Planner chưa áp dụng. Backend 18000 và Metro 8081 trả HTTP 200; header xác nhận TEST guard `gemini-2e-1c`, AI **off**. Tài khoản TEST của iPhone được tìm thấy nhưng chỉ sở hữu 1 PDF cũ 20 trang, 20 chunks, 0 embedding và file không tồn tại trong storage TEST. **Chưa có PDF giả lập được duyệt của tài khoản này.** Ledger vẫn 0 embedding/0 chat, chưa gọi Gemini. Cần upload fixture mới và xác nhận thành công trước phiên AI live; iPhone Chat vẫn NOT TESTED.

Các kết quả lỗi xác thực được ghi bên dưới là diễn biến ở lượt kiểm tra trước; cập nhật mới nhất này thay thế trạng thái blocker database. **Chưa đủ bằng chứng xác nhận demo Chat AI ổn định trên iPhone.**

Không thay đổi `.env` production, database production, migration, feature flags hoặc lịch sử người dùng. Không commit/push. Không gọi Gemini thật trong lượt này.

## 1. Những phần đã sửa

### Dependency và lockfile

Đã dùng Expo CLI để cập nhật đúng ba dependency theo SDK hiện có:

| Package | Phiên bản yêu cầu sau sửa | Phiên bản cài thực tế |
|---|---|---|
| expo | `~58.1.1` | `58.1.1` |
| expo-file-system | `~58.0.16` | `58.0.16` |
| expo-router | `~58.0.34` | `58.0.34` |

`package-lock.json` phiên bản 3 được đồng bộ và `expo install --check` trả **Dependencies are up to date**. Đã cập nhật dependency bắc cầu `cross-spawn` lên **7.1.2** trong phạm vi semver hiện tại; không chạy `npm audit fix --force`, không hạ SDK.

Npm audit cuối lượt: **0 critical, 0 high, 3 moderate**, liên quan `minimatch`, `@expo/fingerprint`, `expo`. Đề xuất tự động của npm có thay đổi lớn không phù hợp SDK hiện tại nên chưa áp dụng. Cần theo dõi bản vá tương thích; chưa kết luận dependency không còn lỗ hổng.

Node hiện tại **25.9.0** nằm ngoài engine mà React Native/Metro hiện khai báo: `^22.13.0 || ^24.3.0 || >=26.0.0`. Các kiểm tra/build trong lượt này vẫn đạt, nhưng nên chuyển môi trường demo sang Node 24 LTS phù hợp. Chưa thay Node toàn hệ thống hoặc PATH.

### Citation mở đúng nội dung trang PDF

Thêm tùy chọn tương thích ngược:

```text
GET /documents/{document_id}/file?page=2
```

- JWT và quyền sở hữu được kiểm tra trước khi đọc file.
- Khi có `page`, API tạo PDF tạm chỉ chứa **trang thật được chọn**; không tạo nội dung hay số trang giả.
- Header `X-StudyAI-Source-Page` ghi số trang gốc; cache private/no-store.
- Không sửa PDF gốc, không ghi database. Worker riêng có timeout, giới hạn số trang/kích thước, thư mục tạm được dọn sau khi dùng.
- Không truyền `page`: giữ luồng trả toàn bộ PDF như trước.
- Citation trong Chat gọi API trên, dùng JWT trong Authorization. Web mở Blob; native tiếp tục dùng Expo FileSystem/Sharing đã có, không thêm native dependency.
- Với nguồn nhiều trang, mở **trang đầu của khoảng trích dẫn**. PDF dẫn xuất chỉ có một trang chứa nội dung của trang gốc đó; không phải trình xem toàn bộ tài liệu tự cuộn tới trang N.

Đã kiểm thử thực tế API với PDF hai trang: chọn trang 2 trả đúng `ORCHID-824`, không chứa text trang 1, file gốc nguyên vẹn; tài khoản khác nhận 404, chưa đăng nhập nhận 401, trang ngoài phạm vi nhận 422. Đã kiểm thử nhấn citation trên Expo Web và nhận HTTP 200 từ endpoint trang nguồn. **Native share sheet/mở PDF trên iPhone chưa xác minh trực tiếp.** Citation của các màn hình khác chưa được đồng loạt chuyển sang cơ chế này.

### Tiến trình và thông báo

- Chat hiển thị số đoạn đã chuẩn bị từ `embedded_chunk_count/chunk_count` API thực trả về.
- Phân biệt hoàn tất với còn đoạn chưa lập chỉ mục; không thêm vòng lặp tự gọi hết các batch.
- Thông báo quota nhắc dừng gửi liên tục; timeout nhắc kiểm tra kết quả đã lưu trước khi gọi lại.
- PDF thiếu file có hướng dẫn upload tài liệu mới đúng môi trường; không tự xóa/ghi đè bản ghi cũ.
- Màn chi tiết PDF áp dụng thông báo lỗi thân thiện cho mở PDF, xử lý và lập chỉ mục.
- Sửa lời hướng dẫn ở chi tiết PDF và Ôn tập: không còn hướng người dùng tới nút thêm Quiz thủ công đã ẩn.

### Tiếp tục kiểm tra trong ngày 06/12

Preflight chạy lại vẫn **FAIL (`OperationalError`)**; chưa xác minh lại được dữ liệu Neon. Đã kiểm tra `.env.test` mà không hiển thị giá trị: URL có scheme/user/password/host/database, cờ xác nhận true, không có placeholder rõ ràng, không có `TEST_DATABASE_URL` trong process ghi đè file. Đây chỉ là kiểm tra cấu hình, **không chứng minh credentials hợp lệ**. Người dùng cần xác nhận đã cập nhật connection string trước khi chạy lại preflight; chưa ghi hoặc gọi Gemini.

Bổ sung `npm run start:test -- --host <IPv4 LAN>`: kiểm tra IP private đang được gán trên máy, từ chối loopback/URL/IP cũ chưa được gán, đặt cả native/Web API cổng 18000 và Metro hostname chỉ trong process. `--check` chỉ kiểm tra, không khởi động Metro. Đã kiểm tra thực tế với `.5`; không chỉnh sửa `.env`.

Bổ sung Web E2E thực sự mở form sửa Quiz: sửa prompt/options/correct index trước khi lưu, xác minh payload POST `/quizzes` và nội dung bài làm. **PASS với AI mock, FastAPI và SQLite**, không thay thế kiểm thử iPhone/Gemini.

## 2. File tạo/sửa trong lượt này

| File | Thay đổi |
|---|---|
| `backend/app/api/documents.py` | File endpoint hỗ trợ đọc riêng trang, giữ JWT/ownership |
| `backend/app/services/pdf_processing.py` | Worker đọc trang PDF có giới hạn và timeout |
| `backend/tests/test_pdf_citation.py` | Test PDF thật, bảo toàn file/metadata, trang lỗi, JWT/ownership |
| `mobile-rn/package.json` | Ba bản vá Expo |
| `mobile-rn/package-lock.json` | Đồng bộ dependencies và bản vá cross-spawn |
| `mobile-rn/src/features/chat/ChatScreen.tsx` | Citation mở trang PDF, loading, tiến trình index từ API |
| `mobile-rn/src/services/library.ts` | Tham số page tùy chọn cho tải PDF |
| `mobile-rn/src/services/pdfAccess.ts` | Tên cache theo trang, kiểm tra page, tiêu đề mở/chia sẻ |
| `mobile-rn/src/features/library/presentation.ts` | Lỗi quota, timeout, thiếu file |
| `mobile-rn/src/features/library/screens/DocumentDetailScreen.tsx` | Hướng dẫn AI/Quiz và hiển thị lỗi |
| `mobile-rn/src/features/learning/ReviewHubScreen.tsx` | Hướng dẫn tạo Quiz phù hợp luồng hiện tại |
| `mobile-rn/tests/api-client.test.mjs` | Kiểm tra request đúng trang, JWT không nằm trong URL |
| `mobile-rn/tests/presentation.test.mjs` | Thông báo quota/timeout/thiếu file |
| `mobile-rn/scripts/browser-completion-test.mjs` | E2E nhấn citation, xác minh protected PDF HTTP 200, đóng tab PDF của test |
| `mobile-rn/scripts/start-test.mjs` | Launcher TEST kiểm tra IP hiện tại, cấu hình API/Metro trong process |
| `mobile-rn/tests/test-launcher.test.mjs` | Kiểm thử ghi đè cấu hình IP cũ và từ chối host không phù hợp |
| `docs/STUDYAI_FINAL_COMPLETION_REPORT.md` | Báo cáo này |

Các thay đổi `run_test_backend.py`, `testing/gemini_budget.py`, `test_gemini_test_budget.py`, `smoke_rag_gemini_test.py` đã có từ trước lượt này; đã đọc/kiểm thử lại, không tạo ledger mới. Các file docs đang bị xóa và `.vscode/settings.json` là trạng thái workspace có sẵn, không tự phục hồi hoặc ghi đè.

## 3. Kết quả kiểm thử mới nhất

| Kiểm tra | Kết quả | Bằng chứng/phạm vi |
|---|---|---|
| Backend toàn bộ, không opt-in Neon | **PASS: 201; SKIPPED: 24** | `python -m pytest -q -rs`, 87,10 giây; 225 cases; không gọi AI thật |
| Hai test PDF citation mới | **PASS: 2** | Nằm trong 201 trên; PDF thật, FastAPI/SQLite riêng |
| Guard Gemini | **PASS: 13 mock cases** | Nằm trong 201; HTTP transport giả, không tiêu thụ ledger được duyệt |
| Frontend tests | **PASS: 31** | API 6, Flashcard 5, Study 5, Learning 7, UI presentation 6, TEST launcher 2 |
| TypeScript | **PASS** | `npm run typecheck` |
| Lint | **PASS** | `npm run lint` |
| Expo compatibility | **PASS** | `expo install --check`, network-enabled check chính thức |
| npm audit | **FAIL còn 3 moderate** | Không còn critical/high; metadata ở `.test-artifacts/npm-audit-final-20261206.json` |
| Export Web | **PASS** | Export `dist/completion-e2e` và `dist/ui-review` |
| Export Android/iOS | **PASS** | `dist/final-native`; không đồng nghĩa chạy thiết bị |
| Metro + bundle iOS | **PASS** | Manifest `exposdk:58.0.0`, bundle 6.174.391 bytes khi kiểm tra |
| API trong bundle iOS | **PASS** | Có `.5:18000`; không có `.17:8000`, `.4:18000`, `.5:8000` |
| Web → FastAPI/JWT/Argon2/files/ORM | **PASS với SQLite và AI mock** | Upload/parse/index/chat/citation/summary/quiz/chấm điểm/ôn sai/thống kê/profile |
| Responsive/deep links | **PASS với HTTP fixtures** | Chrome 320/390/1440px; empty/loading/error, AI off, legacy routes có gate |
| PostgreSQL TEST preflight hiện tại | **FAIL** | `OperationalError`; DNS/TCP PASS nhưng lỗi password authentication được nhận diện; không in thông tin kết nối |
| PostgreSQL integration hiện tại | **NOT TESTED / SKIPPED** | Không opt-in ghi DB sau preflight FAIL |
| Gemini thật trong lượt này | **NOT TESTED** | 0 HTTP embedding, 0 HTTP chat |
| Chat AI trên iPhone | **NOT TESTED** | Chưa có kết quả trực tiếp từ thiết bị |

**Không thay 217 PASS / 6 SKIPPED của audit trước bằng số liệu chạy mới.** Lượt trước có opt-in PostgreSQL. Lượt này không thể chạy lại nhóm đó vì xác thực TEST lỗi; 24 skips là opt-in tắt, không phải tất cả đều thiếu migration.

Artifact Web/FastAPI E2E đã đạt, có kiểm tra click citation:

```text
backend/.test-artifacts/completion-9bcb957d-30c8-4309-aa81-12f76d610602/result.json
mobile-rn/.expo/ui-review/c1e9e3d7-eed5-4f5c-a7af-4178eed74e17/result.json
backend/.test-artifacts/final-ios-bundle.js
```

Có lượt kiểm tra trung gian lỗi cấu hình test harness: tranh cổng Chrome khi chạy đồng thời, export fixture thiếu `/api`, và chụp ảnh khi tab PDF giữ focus. Đã sửa cách chạy tuần tự, base URL fixture và đóng tab do test tạo; các lượt cuối ghi trên đạt. Không dùng các lỗi harness này để kết luận chức năng ứng dụng lỗi.

## 4. Database TEST và PDF thiếu file

`scripts/check_test_database.py` xác nhận URL TEST có cấu hình/được xác nhận và khác URL ứng dụng, sau đó kết nối thất bại do xác thực. Kiểm tra riêng chỉ dùng DNS, TCP và `SELECT 1`; không ghi DB. Không đủ bằng chứng mới để xác nhận revision, chủ sở hữu PDF hoặc trạng thái embedding hiện tại trên TEST.

Audit trước ghi nhận TEST có một PDF ready/20 chunks/0 embedding thuộc tài khoản iPhone nhưng **thiếu file ở storage TEST**. Đây là thông tin lịch sử, chưa đọc lại thành công trong lượt này. Nguyên nhân đã biết của mô hình triển khai: Neon branch sao chép dữ liệu PostgreSQL, không sao chép file trên máy chủ; metadata ready không chứng minh file local tồn tại.

Cách xử lý an toàn:

1. Người dùng lấy lại connection string của đúng branch `studyai-test`, lưu vào `backend/.env.test`, giữ `TEST_DATABASE_CONFIRMED=true`. Không gửi chuỗi kết nối qua chat.
2. Chạy preflight lại, chỉ tiếp tục khi PASS. Việc URL khác ứng dụng và cờ xác nhận không thay cho việc người dùng chọn đúng branch trên Neon Console.
3. Đọc lại PDF của tài khoản TEST; kiểm tra file bằng storage riêng của runner, hash/chunks với fixture được duyệt.
4. Giữ nguyên bản ghi/PDF người dùng cũ. Không copy PDF riêng tư sang TEST để che thiếu storage.
5. Upload **fixture hai trang mới** trong một môn TEST mới từ iPhone. Chưa xác nhận thao tác này hoàn tất.

Không tự sửa mật khẩu, connection string hay dữ liệu để khắc phục lỗi xác thực. Khi preflight chưa PASS, URL tải fixture từ Backend TEST cũng tạm không được phục vụ vì process TEST đã dừng.

## 5. Điều kiện khóa Chat và ngân sách Gemini

Đã giữ nguyên điều kiện trong `ChatScreen.tsx`:

```text
aiReady = status.enabled && status.configured && không có status.error
needsIndexing = có PDF ready với chunk_count > embedded_chunk_count
sourceReady = có PDF ready có text, không còn needsIndexing,
              và danh sách PDF của môn đã tải thành công nếu chọn môn
canAsk = aiReady && (hội thoại đã mở hợp lệ hoặc sourceReady)
```

Ô nhập còn yêu cầu không sending/indexing; nút Gửi còn yêu cầu có câu hỏi và không opening. Không xóa điều kiện để mở khóa giả. Backend vẫn kiểm JWT, scope, ownership, embedding model/provenance/dimension.

Ledger **đã có từ phiên được duyệt**, không reset/tạo lại:

```text
backend/.test-artifacts/manual-backend/gemini-iphone-2e-1c.sqlite3
used: embedding=0, chat=0
limits: embedding=2, chat=1
halted=false
```

Đã đọc lại ledger trong lượt này; còn **2 embedding + 1 chat**, nhưng đây không phải lý do để tự bật AI trước xác nhận upload.

Guard hiện có đã qua test: reserve SQLite atomic trước HTTP send, dùng chung giữa process/restart, tính cả lỗi; SDK attempts=1, transport retries=0; không dùng async bypass, redirect hoặc operation/model ngoài allowlist. Lỗi HTTP/network/body làm halt. Chỉ PDF đúng hash + text hai trang/chunks và câu hỏi được duyệt được phép; Summary/Quiz và các AI entrypoint khác bị chặn trong chế độ này. Guard không thay thế JWT/ownership của API gốc.

Với fixture hai chunks và batch size 32 hiện tại, dự kiến:

| Thao tác | HTTP embedding | HTTP chat |
|---|---:|---:|
| Lập chỉ mục đúng một lần | 1 | 0 |
| Một câu hỏi, embedding truy vấn + trả lời | 1 | 1 |
| Tổng nếu thành công | **2** | **1** |

Đây là dự toán theo code, **không phải số đã tiêu thụ**. Nếu batch/config/ledger khác hoặc có lỗi, dừng; không retry, không dùng ledger khác. Process AI live tự dừng sau 600 giây mặc định; sau thử cần Ctrl+C và đọc ledger. Config lâu dài đã kiểm tra `AI_ENABLED=false`, Flashcard/Planner false, cả hai `.env` được git ignore.

## 6. Tóm tắt và Quiz

### Tóm tắt

Đã đọc `services/document_summary.py`, API `document_summary.py`, `SummaryScreen.tsx`, tests hiện có. Độc lập với chat top-k: lấy toàn bộ text trong phạm vi, map batches tối đa 14.000 ký tự, chia tiếp chunk lớn, reduce nhóm 4, tối đa 160 map batches. Có cảnh báo trang không text, range không hợp lệ/cross-boundary, artifact riêng theo user, lock/resume, xử lý AI lỗi và kết quả không hợp lệ. Mỗi `/advance` chỉ một lời gọi provider; UI có xác nhận xử lý phần còn lại/dừng sau batch, không tự retry lỗi.

Mock tests bao gồm toàn PDF, range, hierarchical reduce, nguồn hợp lệ, quota, khóa đồng thời và bảo toàn tiến trình. Web E2E toàn PDF đã đạt. **Chất lượng tóm tắt tiếng Việt bằng Gemini thật, tài liệu dài thực và thao tác iPhone chưa kiểm chứng.** Artifact nằm storage local, cần backup; stale lock sau crash chưa có tự phục hồi được chứng minh.

### Quiz

Đã đọc model/schema/service/API/màn tạo-làm-kết quả-lịch sử-thống kê. Dùng bảng `quizzes`, `quiz_questions`, `quiz_results` hiện có; không cần migration cho các thay đổi này.

- AI nhận yêu cầu đúng 5/10/15 câu; Pydantic và service kiểm số câu, bốn đáp án, correct index, trùng câu, chunk nguồn và JSON lỗi.
- Đề xuất không tự lưu. UI cho xem/sửa câu hỏi, đáp án, đáp án đúng, giải thích và bỏ câu trước khi lưu; nút thêm thủ công vẫn ẩn. Backend còn giữ API tương thích dữ liệu cũ.
- Sửa đề lưu revision mới. Backend chấm bài; payload snapshot/idempotency bảo toàn kết quả khi câu hỏi thay đổi, không tin điểm client.
- Ôn sai/bỏ trống và thống kê theo môn dựa trên kết quả đã lưu. Legacy không có snapshot không tự dựng lại đáp án lịch sử. Schema Quiz chưa có topic nên chưa thể phân tích topic thật.
- PDF dài lấy mẫu tối đa 12 đoạn trải đều trong budget 14.000 ký tự; có thông báo không bảo đảm bao quát toàn bộ PDF.

Tests mock/backend bao gồm 5/10/15, output AI sai, nguồn giả, quyền sở hữu, đáp án không hợp lệ, revision, idempotency và thống kê. Web E2E tạo 5 câu, sửa prompt/options/đáp án đúng, lưu, làm/nộp, chấm, ôn sai và thống kê đạt. **Chưa xác minh chất lượng câu hỏi Gemini thật hoặc toàn bộ thao tác chỉnh sửa trên iPhone.**

### Dự toán thử thật riêng — chưa được phép thực hiện

Không lấy ngân sách từ ledger RAG. Với một PDF giả lập ngắn đủ kiến thức, mỗi phạm vi tóm tắt chỉ một map batch:

| Hạng mục đề xuất | Chat HTTP tối đa | Embedding |
|---|---:|---:|
| Tóm tắt toàn PDF | 1 | 0 |
| Tóm tắt riêng trang 2 | 1 | 0 |
| Quiz 5/10/15, mỗi loại một yêu cầu | 3 | 0 |
| Tổng đề xuất | **5** | **0** |

Cần duyệt riêng nội dung fixture đủ kiến thức (fixture ORCHID hiện quá ít để mặc định tạo 15 câu chất lượng), dữ liệu text/chunk ID gửi Google, ngân sách HTTP, cơ chế guard riêng, môi trường TEST và việc lưu đề/kết quả thử. Không retry. Nếu bản tóm tắt có nhiều batch, tính lại `maximum_calls` từ job trước khi xin duyệt, không mặc định vẫn 5. Chưa tạo/bật một phiên hoặc ledger AI mới.

## 7. Flashcard và lộ trình

Đã xác nhận một bộ model Flashcard chuẩn trong `models/flashcards.py`; không có lớp Flashcard cạnh tranh trong `study.py`. Có topic, chunk/document/page nguồn, version, lịch ôn đến phút, idempotency, lịch sử; API/schema/UI đã có. Planner có plans/tasks/sessions, timezone, giới hạn phút, version/history và quy tắc ưu tiên. Unit/SQLite tests đã chạy trong bộ backend.

Migration đang chờ theo audit trước:

1. `20261130_0002_flashcards.py` phụ thuộc `20261127_0001`: `flashcard_decks`, `flashcards`, `flashcard_reviews`.
2. `20261130_0003_study_plans.py` phụ thuộc `20261130_0002`: `study_plans`, `study_tasks`, `study_sessions`.

Hash cả ba migration giữ nguyên so với đầu lượt. Không tạo migration mới, không áp dụng migration nào, không bật flags. Revision TEST hiện tại chưa đọc lại được vì lỗi xác thực; trạng thái chưa áp dụng lấy từ audit trước và thông tin người dùng.

Cần duyệt riêng để áp dụng hai migration **trên TEST trước**, kiểm tra constraints/dependency/ownership/idempotency và chạy 4 Flashcard + 2 Planner PostgreSQL tests. Sau đó mới xem xét triển khai ứng dụng và bật tính năng. Khi chưa duyệt, UI tiếp tục thông báo đang hoàn thiện. Không coi việc có source/unit tests là đã sẵn sàng trên Neon/iPhone.

## 8. Lỗi và công việc còn lại theo ưu tiên

Danh sách này cập nhật phạm vi demo; không phải chứng nhận kiểm toán bảo mật toàn hệ thống. **Chưa phát hiện P0 mới trong phạm vi kiểm tra.**

| Mức / mã | Trạng thái / việc cần làm |
|---|---|
| P1-DB | **BLOCKED**: xác thực TEST thất bại; người dùng cần kiểm tra lại `.env.test`, sau đó preflight PASS trước mọi ghi |
| P1-02 | **BLOCKED**: bản PDF thiếu storage theo audit; giữ dữ liệu, upload fixture mới đúng tài khoản; cần đọc lại sau preflight |
| P1-03 | **PARTIAL**: guard/luồng AI đã kiểm thử mock; AI vẫn off, chưa có PDF iPhone mới được xác minh/index trong lượt này |
| P1-04 | **PARTIAL**: Summary/Quiz có backend + Web mock; chất lượng Gemini thật cần ngân sách riêng |
| P1-05 | **BLOCKED nếu thuộc phạm vi demo**: Flashcard/Planner chưa triển khai migration/flags; cần duyệt TEST riêng |
| P1-06 | **NOT TESTED**: iPhone end-to-end, SecureStore, DocumentPicker, mở trang nguồn, câu trả lời và lịch sử |
| P2-NODE | Node 25 ngoài engine được hỗ trợ; chuẩn hóa Node 24 LTS và xác minh lại môi trường demo |
| P2-AUDIT | Còn 3 moderate npm audit; chưa có bản sửa tương thích được áp dụng |
| P2-03 | Nhiều docs bị xóa từ trước, link/hướng dẫn cũ cần đối chiếu; không tự phục hồi thay đổi người dùng |
| P2-05 | Chưa có bằng chứng auth/resource throttling production; guard TEST không thay thế chính sách production |
| P3-01 | Source/archive/scaffold không dùng cần phân loại trước đóng gói; chưa tự xóa |
| P3-02 | PDF scan/OCR chưa hỗ trợ; chỉ demo PDF có text, công bố giới hạn |
| P3-03 | Quiz chưa có topic thật; không trình bày thống kê topic như tính năng đã có |

Hiện danh sách còn **P0: 0 phát hiện mới; P1: 6; P2: 4; P3: 3** theo cách nhóm trên. P1 URL cũ đã sửa ở **process/bundle được kiểm tra**; nếu mở Metro từ shell khác không đặt env, `.env` frontend cũ vẫn có thể gây tái phát. Citation Chat đã sửa và đạt API/Web, phần native nằm trong P1-06. Lời hướng dẫn Quiz cũ đã sửa. Lỗi xác thực TEST là blocker mới so với audit trước.

## 9. Lệnh chạy thực tế và thao tác iPhone

### A. Sau khi người dùng cập nhật `.env.test`

```powershell
Set-Location D:\DACN2\backend
$env:AI_ENABLED = 'false'
$env:FLASHCARDS_ENABLED = 'false'
$env:STUDY_PLANS_ENABLED = 'false'
.\.venv\Scripts\python.exe scripts/check_test_database.py
if ($LASTEXITCODE -ne 0) { throw 'Preflight TEST chưa PASS; không khởi động phiên thử.' }
.\.venv\Scripts\python.exe scripts/run_test_backend.py --gemini-budget-status
```

Chỉ sau preflight PASS, có thể chạy lại 3 RAG PostgreSQL tests bằng mock:

```powershell
$env:STUDYAI_RUN_NEON_AUTH = '1'
.\.venv\Scripts\python.exe -m pytest tests/test_neon_rag.py -q -rs
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

### B. Backend chuẩn bị, AI tắt

```powershell
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000 --gemini-budget-2e-1c
```

Không chạy song song hai server cổng 18000. Không dừng ngẫu nhiên PID của ứng dụng khác. Runner dùng JWT key và storage TEST riêng. Nếu process hiện có là runner TEST của mình thì Ctrl+C đúng terminal đó trước khi chuyển chế độ.

### C. Expo Go, terminal PowerShell khác

```powershell
Set-Location D:\DACN2\mobile-rn
npm.cmd run start:test -- --host 192.168.1.5 --check
if ($LASTEXITCODE -ne 0) { throw 'IP LAN chưa hợp lệ; kiểm tra ipconfig.' }
npm.cmd run start:test -- --host 192.168.1.5
```

Nếu Metro khác chiếm 8081, Ctrl+C đúng terminal StudyAI cũ rồi chạy lại. IP LAN `.5` được `ipconfig` xác nhận; địa chỉ `192.168.56.1` của adapter khác không dùng cho iPhone. Launcher chỉ đặt env trong process, không sửa `.env` lâu dài. URL Metro cần mở trên iPhone: `exp://192.168.1.5:8081`. Sau khi IP mạng thay đổi, truyền IPv4 mới; launcher từ chối dùng IP cũ không còn thuộc máy.

### D. Người dùng chuẩn bị PDF khi TEST đã khôi phục

1. iPhone cùng Wi-Fi với PC; Safari kiểm tra `http://192.168.1.5:18000/health`.
2. Mở `http://192.168.1.5:18000/test/synthetic.pdf`, lưu vào Files. Đây là fixture giả lập hai trang đã duyệt, không phải PDF người dùng.
3. Mở Expo Go bằng Metro hiện tại, Reload; đăng nhập tài khoản TEST đã cung cấp. Nếu đang giữ phiên của backend khác, đăng xuất/đăng nhập lại; không gửi mật khẩu/token vào chat.
4. Tạo môn TEST mới, upload đúng file vừa lưu. Đợi upload/xử lý thành công; mở chi tiết và kiểm tra hai trang, số chunks. **Báo upload thành công trước khi bật Gemini.**
5. Agent kiểm tra lại preflight, ledger và file/hash/chunks/ownership TEST. Chưa có xác nhận bước này trong lượt hiện tại.

### E. Chỉ khi người dùng đã xác nhận upload và kiểm tra an toàn PASS

Vẫn giữ `$env:AI_ENABLED='false'` trong shell; flag sau chỉ bật trong process có guard:

```powershell
Set-Location D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py
if ($LASTEXITCODE -ne 0) { throw 'TEST chưa an toàn.' }
.\.venv\Scripts\python.exe scripts/run_test_backend.py --gemini-budget-status
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000 --gemini-budget-2e-1c --enable-gemini --device-test-seconds 600
```

Đọc ledger trước, không tạo/reset file. Runner kiểm lại đích TEST và budget. Nếu auth/quota/API lỗi hoặc budget không đủ: dừng, không đổi ledger hoặc tự thử lại.

Trên iPhone:

1. Vào chi tiết **PDF giả lập mới** → Hỏi AI; chọn **Theo tài liệu**, không chọn môn cũ hoặc hội thoại cũ.
2. Chọn Kiểm tra lại nếu status còn AI off; `/chat/status` phải enabled/configured true.
3. Bấm **Chuẩn bị PDF cho AI đúng một lần**. Phải thấy đủ `embedded_chunk_count = chunk_count`; fixture dự kiến 2/2. Không bấm lại khi có lỗi.
4. Khi ô nhập/Gửi đã mở, nhập chính xác: **Theo tài liệu, mã phòng thực hành giả lập là gì?**
5. Gửi **một lần**. Kiểm tra câu trả lời có **ORCHID-824**, nguồn là PDF vừa upload và **trang 2**. Nhấn citation, đối chiếu nội dung trang gốc được mở/chia sẻ.
6. Mở Lịch sử, mở lại hội thoại: đúng câu hỏi, câu trả lời và citation. Báo kết quả/thông báo lỗi; không gửi thêm câu hỏi. Ảnh màn hình có thể dùng làm bằng chứng nhưng cần che thông tin nhạy cảm.
7. Ctrl+C Backend live sau thử; timer tự dừng là lớp dự phòng. Đọc lại ledger bằng `--gemini-budget-status`. Không bật AI lâu dài.

Chỉ khi có kết quả trực tiếp của các bước trên mới ghi **iPhone PASS**. IP đúng trong bundle hoặc Gemini backend từng PASS không thay thế bằng chứng đó.

## 10. Mức độ sẵn sàng demo

**Source và kiểm thử mock/Web đã tiến thêm:** dependency check đạt, citation Chat mở đúng trang ở API/Web, tiến trình index và thông báo rõ hơn, bộ kiểm thử mới không có failure chưa xử lý trong phạm vi offline/mock.

**Cập nhật cuối: blocker xác thực TEST đã được giải quyết, preflight PASS.** Demo iPhone còn chờ upload fixture đúng tài khoản và một phiên Gemini có guard. Chưa có bằng chứng để công bố hoàn thành toàn bộ hoặc demo AI iPhone ổn định. Bước tiếp theo: người dùng upload PDF giả lập mới qua Backend TEST AI-off, xác nhận thành công; kiểm tra file/hash/chunks/ownership và ledger trước phiên AI live. Summary/Quiz thật và Flashcard/Planner TEST migration cần phê duyệt riêng như trên.
