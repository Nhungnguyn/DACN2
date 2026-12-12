# StudyAI — Hoàn thiện ba chức năng AI cốt lõi

Ngày: **06/12/2026**. Workspace `D:\DACN2`. Báo cáo này bổ sung `STUDYAI_FINAL_COMPLETION_REPORT.md` với kết quả chạy mới nhất.

**Kết luận:** đã triển khai các sửa đổi an toàn và kiểm thử backend/PostgreSQL/Web bằng mock. **Chưa xác minh Chat Gemini trên iPhone; chưa gọi Gemini thật cho Summary/Quiz. Không kết luận hoàn thành 100%.**

## 1. Tình trạng ban đầu

| Chức năng | Đã có trước lượt này | Phần còn thiếu/rủi ro |
|---|---|---|
| Tóm tắt PDF | Toàn PDF/khoảng trang, map/reduce, artifact riêng theo user, tiến trình, mở lại, xác thực nguồn | POST advance chưa có mốc tiến trình từ client: yêu cầu gửi lặp sau mất phản hồi có thể xử lý batch kế tiếp ngoài ý định; chưa thử Gemini thật |
| Quiz | AI 5/10/15, JSON/Pydantic, review/edit/save, làm bài/chấm backend/snapshot/idempotency/history/ôn sai/thống kê | Editor cho giảm câu bốn lựa chọn còn ba; cần giữ chuẩn AI bốn đáp án mà không phá Quiz legacy; chưa thử chất lượng Gemini thật |
| Chat RAG | API, pgvector, Gemini provider, status/gates, citation mở trang thật, lịch sử, TEST HTTP budget guard | Sau POST thành công, GET lịch sử lỗi khiến UI bỏ lỡ hiển thị câu trả lời đã nhận; iPhone chưa có bằng chứng; chưa tìm thấy PDF mới đúng tài khoản |

Đã đọc source, báo cáo trước, các thay đổi Git chưa commit. Giữ nguyên các thay đổi có sẵn và các docs đang bị xóa; không reset/restore workspace.

## 2. Các lỗi đã sửa

### Tóm tắt: chống tiến thêm batch do gửi lặp

Thêm body **tùy chọn, tương thích ngược** cho endpoint hiện có:

```http
POST /summaries/{id}/advance
Content-Type: application/json

{"expected_successful_calls": 0}
```

- So sánh mốc bên trong lock của artifact, sau kiểm tra chủ sở hữu.
- Mốc bằng tiến trình đã lưu: chỉ xử lý một batch tiếp theo.
- Mốc cũ hơn tiến trình đã lưu: trả trạng thái đã lưu, **không gọi provider**.
- Mốc vượt tiến trình: 409, yêu cầu tải lại trạng thái.
- Âm, boolean, chuỗi thay số: 422.
- Frontend truyền mốc cho cả xử lý một phần và xử lý phần còn lại; khi lỗi chỉ GET trạng thái, không tự retry provider.
- Client cũ không gửi body vẫn được hỗ trợ; không tuyên bố các client cũ có bảo vệ gửi lặp theo mốc này.

Không thay schema hoặc migration. Không bảo đảm exactly-once với nhà cung cấp nếu process/disk hỏng giữa nhận phản hồi AI và ghi artifact; lỗi/timeout không tự retry và thử thật phải có HTTP budget riêng.

### Chat: giữ câu trả lời đã nhận khi lịch sử tạm mất kết nối

- Dùng trực tiếp `answer`, `citations`, `conversation_id` đã được backend trả thành công để hiển thị ngay.
- Nếu GET lịch sử thất bại, vẫn thấy câu trả lời và nguồn; xuất hiện **Tải lại lịch sử**.
- Nút này chỉ GET, không gửi lại câu hỏi và không tốn thêm lượt AI.
- Tạm không cho hỏi tiếp trong hội thoại chưa đồng bộ, giữ toàn bộ điều kiện `aiReady`, `sourceReady`, `canAsk` và JWT/ownership backend.
- ID hàng và thời điểm nhận phía client chỉ phục vụ UI; GET lịch sử thành công thay bằng dữ liệu server. Không tạo câu trả lời, citation hoặc lịch sử database giả.

### Quiz: giữ bốn lựa chọn khi sửa câu do AI đề xuất

- Câu đang có bốn đáp án phải tiếp tục có đúng bốn đáp án khi sửa; thông báo rõ nếu người dùng xóa còn ba.
- Quiz legacy có 2–6 đáp án vẫn được giữ khả năng chỉnh sửa theo thiết kế cũ. Không xóa dữ liệu hoặc đổi API lưu đề.
- Tiếp tục kiểm trùng, nội dung trống, correct index và trang nguồn. Không khôi phục nút thêm thủ công.
- Summary/Quiz dùng thông báo quota/timeout thân thiện đã có.

## 3. Các file tạo/sửa trong lượt này

| File | Nội dung |
|---|---|
| `backend/app/schemas/document_learning.py` | Schema SummaryAdvance với mốc tiến trình strict |
| `backend/app/api/document_summary.py` | Body advance tùy chọn, truyền mốc vào service |
| `backend/app/services/document_summary.py` | So sánh mốc dưới lock, trả trạng thái lưu khi request cũ |
| `backend/tests/test_document_learning.py` | API test gửi lặp/future checkpoint/dữ liệu sai |
| `backend/tests/test_neon_document_learning.py` | PostgreSQL kiểm chứng POST lặp không gọi AI lần hai |
| `backend/testing/learning_fixture.py` | Nội dung giả lập công khai, PDF hai trang/32 ý |
| `backend/scripts/prepare_learning_fixture.py` | Tạo PDF local, không DB/AI, không ghi đè fixture khác |
| `backend/tests/test_learning_fixture.py` | Hai trang đọc được, giữ đủ text, fixture tái tạo ổn định |
| `mobile-rn/src/services/documentLearning.ts` | Truyền checkpoint cho advance |
| `mobile-rn/src/features/learning/learningState.ts` | Truyền mốc thực tế từng batch |
| `mobile-rn/src/features/learning/SummaryScreen.tsx` | Nối checkpoint, thông báo lỗi |
| `mobile-rn/src/features/learning/QuizCreateScreen.tsx` | Bốn đáp án khi sửa câu AI, thông báo lỗi |
| `mobile-rn/src/features/chat/chatState.ts` | Hiển thị phản hồi đã được xác nhận trước khi sync history |
| `mobile-rn/src/features/chat/ChatScreen.tsx` | Phục hồi history bằng GET và gate khi chưa đồng bộ |
| `mobile-rn/tests/chat-state.test.mjs` | Giữ đúng phản hồi/citation, không trộn hội thoại |
| `mobile-rn/tests/document-learning-client.test.mjs` | Checkpoint trong request và chuỗi batch |
| `mobile-rn/scripts/browser-ui-test.mjs` | Mô phỏng lỗi history GET sau POST, kiểm tra phục hồi không hỏi lại |
| `mobile-rn/scripts/browser-completion-test.mjs` | Kiểm tra editor từ chối ba đáp án, sửa/lưu bốn đáp án |
| `mobile-rn/package.json` | Đưa chat state tests vào bộ frontend |
| `docs/STUDYAI_3_AI_FEATURES_COMPLETION.md` | Báo cáo này |

Các sửa dependency/citation/launcher và guard TEST đã có từ các lượt trước, không viết lại. Không sửa `.env` production, migration, ledger, feature flags hoặc Gemini provider trong lượt này.

## 4. Chức năng và API đã kiểm thử

### Summary

- `POST/GET /documents/{id}/summaries`: scope toàn PDF/range, owner, khởi tạo không gọi AI.
- `GET /summaries/{id}`: mở lại tiến trình/kết quả đã lưu.
- `POST /summaries/{id}/advance`: map/reduce, checkpoint, lỗi provider/output/source, không tự retry.
- Tài liệu dài: toàn text trong phạm vi được đưa qua map/reduce; map budget 14.000 ký tự, reduce nhóm 4, tối đa 160 map batches; không thay bằng top-k RAG.
- Trang không có text hoặc chunk vượt ranh giới phạm vi có thông báo/validation, không giả OCR.
- Artifact riêng theo user trên storage, không phải bảng Summary trên Neon; cần backup storage.

### Quiz

- `POST /documents/{id}/quiz-suggestions`: đúng 5/10/15 câu, bốn đáp án, JSON/source/count/duplicate validation.
- `POST /quizzes`, `POST /quizzes/{id}/revisions`, `GET /quizzes/{id}/author`: review, lưu, sửa bằng revision mới.
- `GET /quizzes/{id}`: bài làm không trả đáp án đúng.
- `POST /quizzes/{id}/submissions`: chấm backend, revision/idempotency, snapshot.
- `GET /quiz-results`, `GET /quiz-results/{id}?wrong_only=true`, `GET /quiz-statistics`: lịch sử, ôn sai/bỏ trống và thống kê theo môn.
- Frontend E2E: tạo 5 câu bằng mock, sửa câu/các đáp án/correct index, từ chối ba lựa chọn, lưu, làm/nộp, xem điểm/ôn sai/thống kê.
- Backend tests kiểm đủ 5/10/15, không dùng UI 5 câu để suy ra UI native 10/15 đã PASS.

### Chat RAG

- `GET /chat/status`, conversations/history, `POST /documents/{id}/index`, `POST /chat/ask` được kiểm thử bằng mock/PostgreSQL và Web.
- `GET /documents/{id}/file?page=N` có JWT/owner, trả riêng trang gốc; test PDF thật và Web click citation đã có/được chạy trong hồi quy.
- Mất history GET vẫn thấy câu trả lời đã nhận và phục hồi bằng GET, không có POST ask thứ hai trong browser test.
- Mock RAG không chứng minh câu trả lời Gemini thật. Metadata citation hợp lệ không chứng minh mọi phát biểu AI đều đúng.

## 5. Kết quả kiểm thử thực tế

| Nhóm | Kết quả mới nhất | Phạm vi |
|---|---|---|
| TEST preflight | **PASS** | Target được xác nhận, khác DB ứng dụng; revision `20261127_0001`, 10 bảng |
| Toàn backend | **221 PASS, 6 SKIPPED** | 227 cases, 114,92 giây, opt-in PostgreSQL TEST, AI mock |
| RAG + document-learning PostgreSQL riêng | **6 PASS** | Đã chạy trước full regression; rollback fixture, không phải Gemini thật |
| TEST guard | **13 PASS mock** | Nằm trong full suite, HTTP reserve/persist/restart/no-retry/failure halt/allowlist |
| Frontend | **34 PASS** | API 6 + Flashcard 5 + Study 5 + Learning 8 + presentation/launcher/chat state 10 |
| TypeScript/lint | **PASS** | Sau các sửa frontend |
| Expo dependency check | **PASS** | Dependencies are up to date |
| Export Web | **PASS** | `dist/ui-review`, `dist/completion-e2e` |
| Export Android/iOS | **PASS** | `dist/three-ai-native`; không phải native runtime test |
| Browser UI fixtures | **PASS** | 320/390/1440px, empty/loading/error, AI/indexing gate, history failure recovery, routes |
| Browser → FastAPI E2E | **PASS mock/SQLite** | PDF, RAG/citation, Summary, edit/save/submit Quiz, ôn sai, thống kê, profile |
| pgvector | **PASS đọc cấu hình TEST** | Extension tồn tại, cột `vector`, 2 vector đã lưu có dimension 768; không tạo vector mới |
| Metro iOS bundle | **PASS** | API `.5:18000` và mã Chat recovery mới có trong bundle |
| Gemini thật lượt này | **NOT TESTED** | 0 embedding HTTP, 0 chat HTTP |
| iPhone Chat/Gemini/citation/history | **NOT TESTED** | Chưa xác minh đúng upload/account hoặc nhận kết quả thiết bị |

6 SKIPPED: 4 PostgreSQL Flashcard vì thiếu `0002`, 2 Planner vì thiếu `0003`. Không tự chạy migration để biến SKIPPED thành PASS.

Artifact:

```text
backend/.test-artifacts/three-ai-features-pytest.xml
backend/.test-artifacts/completion-7e9bd7bd-a7c0-437e-a63d-2c2ee33739fd/result.json
mobile-rn/.expo/ui-review/427762d5-683d-472d-8148-04a8c3813914/result.json
backend/.test-artifacts/three-ai-ios-bundle.js
```

Backend PostgreSQL test writes được thực hiện sau preflight và rollback trong TEST fixture. Web E2E dùng SQLite/file root riêng; không ghi Neon. Không có production writes hoặc migration.

## 6. Gemini thật và ngân sách

Không thực hiện lời gọi Gemini thật trong lượt này. Kết quả RAG Gemini thật lịch sử trong báo cáo trước vẫn là bằng chứng **backend lịch sử**, không đổi thành iPhone PASS hoặc Summary/Quiz PASS.

Ledger được duyệt:

```text
backend/.test-artifacts/manual-backend/gemini-iphone-2e-1c.sqlite3
used embedding=0, chat=0; limits embedding=2, chat=1; halted=false
```

Đã so sánh read-only profile của ledger với hash định danh URL TEST hiện cấu hình và SHA256 fixture ORCHID: **khớp**. Không khởi tạo/reset/thay file ledger. SDK guard đã kiểm bằng mock: reserve trước HTTP, tính cả lỗi, không retry, không tạo đường bypass async/redirect, scope tài liệu và câu hỏi duyệt sẵn. Không xem SDK method call là số HTTP thực nếu chưa qua guard.

Ngân sách RAG còn **2 embedding + 1 chat**: dự kiến 1 embedding batch cho 2 chunks, 1 query embedding, 1 chat. Nếu lỗi/quota/budget thiếu, dừng; không dùng Summary/Quiz hoặc câu hỏi thứ hai trong ledger này.

## 7. Trạng thái iPhone và việc đang bị chặn

- `ipconfig`: Wi-Fi hiện `192.168.1.5`; không mặc định từ báo cáo cũ.
- Backend TEST cổng 18000, host 0.0.0.0; `/health` HTTP 200 và header guard `gemini-2e-1c`, AI **off**.
- Đã restart đúng TEST runner AI-off để nạp source mới; giữ storage/JWT key/ledger có sẵn.
- Metro 8081 đang dùng launcher TEST; đã tải bundle iOS xác minh API `http://192.168.1.5:18000` và code recovery.
- Người dùng báo upload thành công, nhưng truy vấn TEST sau đó **chưa thấy bản upload mới của tài khoản iPhone đã cung cấp**.
- TEST có 2 PDF: tài khoản đã biết sở hữu PDF 20 trang/20 chunks/0 embedding, file thiếu; PDF giả lập hai trang/file+hash hợp lệ từ smoke trước thuộc tài khoản khác.
- Không lấy PDF tài khoản khác để demo thay, không tự đăng nhập/giả JWT và không copy PDF riêng tư.
- Đã hỏi email tài khoản thực tế và tên PDF vừa upload để phân biệt sai account, sai backend/Metro cũ hoặc upload chưa hoàn tất. **Chưa có câu trả lời xác minh.**

Vì vậy chưa bật AI live dù guard và ngân sách đạt. Cần xác minh đúng PDF owned của tài khoản thiết bị trước. Báo đã upload không tự chứng minh backend TEST nhận đúng file.

## 8. Fixture và kế hoạch thử Summary/Quiz riêng

Đã tạo file local, chưa upload hoặc gửi Google:

```text
backend/.test-artifacts/learning-fixture/studyai-summary-quiz-synthetic.pdf
SHA256 c60db3010227f619f96d699843c6e9553b423204a088e1325a7d6d586587cc13
```

Hai trang tiếng Anh có text chọn được, 32 ý công khai tự biên soạn về cơ sở dữ liệu/transaction/xác thực/PDF/RAG; không có thông tin cá nhân, API key hoặc ORCHID-824. Nội dung chính xác có thể duyệt trong `backend/testing/learning_fixture.py`; test parser kiểm đủ mọi đoạn. Provider hiện được hướng dẫn trả tiếng Việt. Fixture khác file ORCHID để tránh nhầm phạm vi cấp phép.

Dự toán sau khi tạo job xác nhận mỗi phạm vi chỉ một map batch:

| Live test đề xuất | Chat HTTP tối đa | Embedding HTTP |
|---|---:|---:|
| Summary toàn PDF | 1 | 0 |
| Summary trang 2–2 | 1 | 0 |
| Quiz 5 câu | 1 | 0 |
| Quiz 10 câu | 1 | 0 |
| Quiz 15 câu | 1 | 0 |
| Tổng | **5** | **0** |

Đây là **đề xuất chưa được phê duyệt**, không được trừ vào ledger RAG. Request sẽ chứa text fixture/chunk IDs cần cho citation và system instructions; không gửi email, JWT, mật khẩu, URL DB hoặc tài liệu riêng tư.

Thiết kế bộ giới hạn độc lập đề xuất:

- Ledger learning riêng, profile gắn TEST identity + fixture SHA + model + phạm vi 2 Summary/3 Quiz; chỉ khởi tạo sau phê duyệt, không dùng/reset ledger RAG.
- Reserve atomic ở HTTP transport trước send; giới hạn chat 5, embedding 0, tính cả request lỗi, không reset khi restart.
- SDK retry attempts=1, transport retries=0; chặn async/redirect/host/model/operation khác.
- API allowlist chỉ summary advance của job được duyệt và quiz-suggestions count 5/10/15 trên đúng document/hash/owner; số batch thật quyết định budget, không dựa vào số lần bấm nút.
- GET/preview/save/submit Quiz không được gọi provider. Gặp lỗi provider/database/quota dừng và giữ evidence.
- **Chưa triển khai hoặc bật guard live riêng này.** Guard RAG hiện tại cố ý chặn Summary/Quiz; không nới allowlist đó để dùng trái ngân sách.

Kịch bản kiểm tra sau duyệt: upload fixture đúng TEST account; Summary toàn PDF có ý từ cả hai trang, range 2–2 không dùng trang 1; mở lại summary không tăng calls. Quiz mỗi count phải đúng số, bốn lựa chọn khác nhau, correct index hợp lệ, nguồn/trang có thật; người dùng review/edit trước lưu, nộp một lần, kiểm điểm/snapshot/ôn sai. Lưu job/result IDs và đối chiếu HTTP ledger. Không tự retry output AI sai hoặc tự gọi thêm AI để đánh giá chất lượng.

## 9. Lệnh khởi động chính xác

### Backend TEST chuẩn bị, AI off

```powershell
Set-Location D:\DACN2\backend
$env:AI_ENABLED='false'
$env:FLASHCARDS_ENABLED='false'
$env:STUDY_PLANS_ENABLED='false'
$env:PYTHONUNBUFFERED='1'
.\.venv\Scripts\python.exe scripts/check_test_database.py
if ($LASTEXITCODE -ne 0) { throw 'Preflight TEST chưa PASS.' }
.\.venv\Scripts\python.exe scripts/run_test_backend.py --gemini-budget-status
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000 --gemini-budget-2e-1c
```

Nếu cổng đã chạy đúng TEST runner thì giữ process hiện tại; khi đổi chế độ, Ctrl+C đúng terminal runner trước, không dừng PID ngẫu nhiên.

### Expo Go

```powershell
Set-Location D:\DACN2\mobile-rn
ipconfig
npm.cmd run start:test -- --host 192.168.1.5 --check
if ($LASTEXITCODE -ne 0) { throw 'Cập nhật IPv4 LAN phù hợp.' }
npm.cmd run start:test -- --host 192.168.1.5
```

Mở `exp://192.168.1.5:8081` trên iPhone cùng Wi-Fi. Nếu IP đổi, truyền IP thực tế; không sửa `.env` lâu dài. Nếu Metro đã chạy đúng launcher thì Reload app hiện tại; không mở thêm server tranh 8081.

### Phiên RAG thật — CHƯA khởi động

Chỉ sau khi xác nhận lại account/file/hash/chunks/ownership và preflight + ledger vẫn PASS, dừng TEST AI-off rồi:

```powershell
Set-Location D:\DACN2\backend
$env:AI_ENABLED='false'
$env:FLASHCARDS_ENABLED='false'
$env:STUDY_PLANS_ENABLED='false'
.\.venv\Scripts\python.exe scripts/check_test_database.py
if ($LASTEXITCODE -ne 0) { throw 'Dừng: TEST không an toàn.' }
.\.venv\Scripts\python.exe scripts/run_test_backend.py --gemini-budget-status
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000 --gemini-budget-2e-1c --enable-gemini --device-test-seconds 600
```

Không đổi `$env:AI_ENABLED` thành true lâu dài; flag chỉ bật trong process guard. SDK/models: `gemini-3.5-flash-lite`, `gemini-embedding-001`, 768 chiều. Timer tối đa 600 giây theo lệnh; Ctrl+C sau thử và đọc lại ledger. Không chạy lại smoke test cũ.

## 10. Công việc chưa hoàn thành

- Xác minh email/PDF thực tế trên iPhone, upload owned fixture mới đúng TEST, index và một câu hỏi thật; đang chờ thông tin thiết bị, không thể tự thao tác iPhone.
- Chất lượng Summary/Quiz Gemini thật, tiếng Việt và PDF phức tạp; chưa cấp ngân sách riêng.
- Không chứng minh mọi câu hỏi/tóm tắt đều đúng nghĩa chỉ bằng Pydantic/citation IDs; vẫn cần review nội dung có nguồn. Không có semantic judge tự gọi thêm API.
- PDF scan cần OCR, chưa hỗ trợ; PDF dài Quiz dùng mẫu nguồn, không bảo đảm bao phủ mọi trang.
- Artifact summary local cần backup; stale lock sau crash cần xử lý có kiểm tra, không tự xóa lock/dữ liệu.
- Node 25.9.0 ngoài engine RN/Metro khai báo và 3 npm moderate từ lượt trước còn tồn tại; chưa đổi runtime toàn hệ thống hoặc force downgrade dependencies.
- Flashcard/Planner chưa migration/flags; giữ SKIPPED, không tự mở rộng phạm vi.

## 11. Những quyền cần duyệt riêng

1. Nội dung fixture Summary/Quiz và budget tối đa **5 chat/0 embedding**, không retry, TEST only.
2. Triển khai/khởi tạo HTTP guard learning độc lập với profile/ledger riêng sau duyệt; không chạm ledger RAG.
3. Bất kỳ migration TEST/production hoặc mở Flashcard/Planner đều cần yêu cầu riêng. Lượt này không cần schema mới cho ba chức năng AI.

RAG 2e/1c đã có phê duyệt; **không yêu cầu duyệt lại cùng ngân sách**. Điểm đang chờ là xác minh account/file và bằng chứng thiết bị, không phải xin thêm quyền gọi RAG.

## 12. Checklist demo ba chức năng

### RAG iPhone

- [x] Preflight TEST, pgvector, ledger/profile, mock guard và API URL kiểm tra đạt.
- [ ] Xác nhận email và PDF upload mới đúng TEST, file/hash/chunks/owner hợp lệ.
- [ ] Bật phiên AI có guard, status enabled/configured true.
- [ ] Chọn **Theo tài liệu**, PDF giả lập mới; chuẩn bị đúng một lần, đủ 2/2 chunks dự kiến.
- [ ] Gửi một lần: **Theo tài liệu, mã phòng thực hành giả lập là gì?**
- [ ] Đáp án **ORCHID-824**, nguồn đúng PDF và **trang 2**; mở/chia sẻ trang thực trên iPhone.
- [ ] Mở lại lịch sử, kiểm question/answer/citation; đọc ledger và dừng AI process.

### Summary

- [x] Toàn PDF/range, long-document pipeline, lỗi/source/checkpoint/resume kiểm thử mock.
- [x] Fixture learning đủ text đã tạo, chưa gọi provider.
- [ ] Phê duyệt budget/content/guard learning riêng.
- [ ] Chạy toàn PDF và range bằng Gemini thật, review nguồn và mở lại không tốn thêm calls.

### Quiz

- [x] Backend mock 5/10/15, JSON/ownership/snapshot/idempotency/grade/statistics đạt.
- [x] Web UI mock tạo/review/edit đúng bốn đáp án/lưu/làm/ôn sai đạt.
- [ ] Budget learning riêng được duyệt và Gemini tạo 5/10/15 đạt chất lượng.
- [ ] Thao tác native thực và số liệu/lịch sử được người dùng xác nhận.

**Chỉ đóng các checkbox thiết bị/provider sau bằng chứng tương ứng. Hiện source và kiểm thử tự động đã tiến thêm; demo ba AI thật chưa hoàn tất.**
