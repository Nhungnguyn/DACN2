# StudyAI — đồng bộ và hoàn thiện Flashcard

Ngày 30/11/2026. **Đánh giá: PARTIAL.** Đã chỉnh code và chạy kiểm thử cục bộ. Chưa chạy PostgreSQL integration, AI thật hoặc điện thoại; không kết luận hoàn thành triển khai production.

## 1. Chức năng và kết quả rà soát

Thiết kế chuẩn là `backend/app/models/flashcards.py` và `backend/app/schemas/flashcards.py`. Tại thời điểm đọc source, **không có class Flashcard trùng trong study.py**; không xóa class nào để giả định đã giải quyết một xung đột không còn tồn tại. Đã bổ sung kiểm thử registry và AST để phát hiện nếu có hai model/song song trong tương lai.

Các chức năng hiện có tiếp tục dùng cùng một hệ thống:

- Bộ thẻ theo môn hoặc PDF, CRUD thủ công, danh sách và chi tiết thẻ, nhãn topic tùy chọn.
- Nguồn PDF/chunk/trang được kiểm tra quyền, môn và phạm vi bộ thẻ. Mới: khi gửi chunk hợp lệ mà thiếu trang, backend lấy page_start từ chunk đã xác minh. Từ chối phạm vi trang không khớp metadata PDF.
- Lật thẻ, ôn thẻ đến hạn, bốn mức đánh giá, lịch sử. Giữ versioning và idempotency; mã trùng nhưng payload khác trả 409.
- Lịch tính theo phút trên server UTC, hiển thị giờ địa phương ở client. Không đổi thuật toán gốc.
- Mới: snapshot thẻ đang gửi kết quả, giữ nguyên ID/version/payload khi retry sau lỗi mạng hoặc danh sách được tải lại. Trạng thái lật gắn với ID + version; đổi thẻ/phiên bản không tự lộ đáp án của thẻ mới.
- Mới: giữ màn hình con khi chỉ đang kiểm tra lại feature flag lúc focus, tránh làm mất phiên ôn hoặc form đang nhập. Form thẻ chặn nhấn lưu lặp và chỉnh nội dung khi đang lưu; sửa thẻ không nguồn trong bộ gắn PDF vẫn giữ trạng thái không nguồn.
- AI đề xuất vẫn tắt mặc định. Mới: kiểm tra toàn bộ JSON bằng Pydantic, giới hạn số thẻ/nội dung, UUID chunk và chặn trường tự khai báo trang/document. Document/trang lấy từ DB và kiểm tra lại trước khi trả đề xuất. Không tự lưu; người dùng xem/sửa rồi lưu thủ công.
- Thống kê lấy score/total và answers đã lưu; phân quyền và nguồn PDF/trang được giữ nguyên. QuizQuestion hiện không có topic nên nhóm theo môn, PDF/trang, không chế ra chủ đề. Nhãn topic của Flashcard không được coi là topic có sẵn của Quiz.

**Rating thống nhất:** Quên=`again`, Khó=`hard`, Nhớ=`good`, Dễ=`easy`. Nhãn frontend dùng một module chung cho màn ôn và lịch sử.

| Rating | Khoảng ôn tiếp theo |
|---|---|
| again | 10 phút; repetitions=0, lapses tăng 1 |
| hard | max(1 ngày, ceil(khoảng cũ × 1,2)) |
| good | repetitions=0: 1 ngày; sau đó max(3 ngày, khoảng cũ × 2) |
| easy | max(4 ngày, ceil(khoảng cũ × 2,5)) |

Tối đa 365 ngày, tính từ thời gian server ghi nhận lượt ôn. Đây là heuristic tự đánh giá, không phải chứng nhận thành thạo. Sửa nội dung thẻ đưa thẻ về ôn hiện tại và giữ lịch sử.

## 2. File tạo/chỉnh sửa trong lượt này

| File | Thay đổi |
|---|---|
| `backend/app/models/flashcards.py` | Đặt tên PK/FK khớp migration hiện có; giữ nguyên cột, kiểu và ý nghĩa thiết kế chuẩn |
| `backend/app/schemas/flashcards.py` | Thêm AISuggestedCard/AISuggestionBatch để validate cả JSON từ AI |
| `backend/app/services/flashcards.py` | Validate AI bằng Pydantic, kiểm tra lại nguồn, suy ra trang từ chunk hợp lệ |
| `backend/app/api/flashcards.py` | Kiểm tra quyền môn khi lọc danh sách bộ thẻ |
| `backend/scripts/audit_flashcard_schema.py` | **Mới:** audit revision/bảng chỉ đọc; không in URL/key/password, không migration |
| `backend/tests/test_flashcard_design.py` | **Mới:** một bộ model; so sánh cột/default/constraint/index với migration offline |
| `backend/tests/test_flashcards.py` | Bổ sung kiểm thử bốn rating qua HTTP, lịch sử/idempotency, nguồn tự suy ra và dữ liệu AI sai |
| `mobile-rn/src/features/flashcards/reviewState.ts` | **Mới:** rating labels, snapshot lượt ôn và khóa trạng thái lật theo version |
| `mobile-rn/src/features/flashcards/ReviewScreen.tsx` | Retry gắn đúng thẻ và payload ban đầu; không dùng trạng thái lật của thẻ cũ |
| `mobile-rn/src/features/flashcards/HistoryScreen.tsx` | Dùng ánh xạ rating chung |
| `mobile-rn/src/features/flashcards/components.tsx` | Giữ phiên khi focus reload, chặn double-save, khóa field lúc lưu, giữ nguồn null |
| `mobile-rn/tests/flashcard-client.test.mjs` | **Mới:** kiểm thử service TypeScript thật qua HTTP fixture và trạng thái retry |
| `mobile-rn/package.json` | Thêm `test:flashcards`; không thêm dependency |
| `docs/FLASHCARDS_GUIDE.md` | Sửa lệnh migration test để tránh dùng nhầm DATABASE_URL mặc định, cập nhật trạng thái kiểm chứng |
| Báo cáo này, liên kết trong README và báo cáo trước | Chỉ rõ kết quả mới và giới hạn |

Không chỉnh study.py vì tại thời điểm kiểm tra không có định nghĩa Flashcard ở đó. Không chỉnh hai migration, `.env` thật, database production hoặc cấu hình Windows. Không commit/push.

## 3. Danh sách API cuối cùng

Tất cả có authentication; resource thuộc tài khoản khác trả 404. Feature tắt trả 503 ở các endpoint nghiệp vụ, `/status` vẫn đọc được cấu hình khi đăng nhập.

| Method | Endpoint | Chức năng |
|---|---|---|
| GET | `/flashcards/status` | Trạng thái cấu hình Flashcard/AI |
| GET / POST | `/flashcards/decks` | List theo môn, phân trang / tạo bộ |
| GET / PATCH / DELETE | `/flashcards/decks/{id}` | Chi tiết / sửa tên và mô tả / xóa có cascade thẻ-lịch sử |
| GET | `/flashcards/cards` | List, lọc deck_id, due_only, limit/offset |
| POST | `/flashcards/decks/{id}/cards` | Tạo thẻ thủ công hoặc lưu đề xuất đã duyệt |
| GET / PATCH / DELETE | `/flashcards/cards/{id}` | Chi tiết / sửa với expected_version / xóa |
| POST | `/flashcards/cards/{id}/reviews` | Rating + expected_version + request_id |
| GET | `/flashcards/reviews` | Lịch sử theo tài khoản/thẻ |
| POST | `/flashcards/decks/{id}/suggestions` | Đề xuất AI có nguồn, không tự lưu |
| GET | `/flashcards/weaknesses` | Tổng đúng/sai, nhóm cần ôn và gợi ý thẻ, lọc môn |

Thao tác lật thẻ là UI cục bộ; chỉ nút đánh giá mới ghi lịch sử qua API. Không tạo API ghi lượt ôn chỉ vì người dùng xem đáp án.

## 4. Cấu trúc cuối cùng

- **flashcard_decks:** id, user_id, subject_id, document_id tùy chọn, name, description, timestamps.
- **flashcards:** id, user_id, deck_id, question, answer, topic; source_document_id/source_chunk_id/source_page tùy chọn; due_at, interval_minutes, repetitions, lapses, version, timestamps.
- **flashcard_reviews:** id, user_id, card_id; request_id, rating, card_version, question_snapshot; previous_due_at/next_due_at, previous_interval_minutes/interval_minutes, reviewed_at.

FK composite bảo vệ owner của môn/PDF/bộ/thẻ. Nguồn chunk có FK và được API kiểm tra cùng document/owner/phạm vi trang. Unique `(user_id,request_id)` phục vụ idempotency. Nguồn được RESTRICT để không mất tham chiếu; người dùng xóa thẻ/bộ có xác nhận thì cascade lịch sử thuộc chính thẻ/bộ. Không xóa PDF/môn cùng thao tác.

Chưa có topic ở bảng QuizQuestion, nên không thay schema cũ chỉ để giả định hỗ trợ phân tích topic. Dữ liệu chi tiết answers hỗ trợ dạng `{UUID_câu_hỏi: index_đáp_án_0_based}`; entry khác được bỏ qua có thống kê. Tổng điểm lấy từ score/total, phân tích chi tiết tối đa 500 lượt gần nhất. Chỉ đưa tín hiệu ưu tiên ôn sau ít nhất 5 câu trả lời thuộc 3 lượt làm, ít nhất 2 sai và tỷ lệ đúng <60%; không kết luận năng lực.

## 5. Migration và trạng thái áp dụng

**Giữ nguyên** `20261130_0002_flashcards.py`, không viết lại. Việc chưa chứng minh được trạng thái trên mọi database cần giữ là lý do không sửa migration hiện có. Metadata model được đồng bộ tên constraint với file đã có, không yêu cầu DDL mới cho thay đổi code trong lượt này.

Hash SHA-256 trước/sau giống nhau:

```text
20261127_0001_initial_schema.py
ecc0200924e708d998cecf28697c2c97809344d209cafe147b91239985c245aa

20261130_0002_flashcards.py
f5037925087e054c0a88b89419f3316b57b16720e6b91cd07a99d51a395f9052
```

Audit chỉ đọc database ứng dụng thất bại với OperationalError; không in chi tiết có thể chứa secret. Audit test dừng do thiếu TEST_DATABASE_URL. **Chưa xác nhận trạng thái áp dụng hiện tại**, không suy diễn từ kết quả lịch sử. Không chạy upgrade, downgrade, stamp, reset hoặc create_all trên Neon. Revision 0002 vẫn là bản đề xuất trong workspace cần kiểm chứng và duyệt trước khi triển khai lên target chưa có nó. Nếu database nào đã áp dụng schema khác cùng revision, cần kế hoạch migration mới sau khi audit, không sửa lịch sử.

## 6. Kiểm thử thực tế

| Kiểm tra trong lượt này | Kết quả |
|---|---|
| Toàn bộ pytest `-q -W error`, bật integration opt-in | **103 passed, 19 skipped** |
| Nhóm Flashcard và đồng bộ thiết kế | **27 passed**, gồm tests SQL/HTTP trên database bộ nhớ, logic thuần và metadata offline |
| Bốn rating lưu qua HTTP và lịch sử/retry | **PASS cục bộ**, kiểm tra chính xác chênh lệch thời gian theo phút |
| CRUD, due filter, ownership A/B, version, nguồn PDF/chunk/trang | **PASS cục bộ** |
| Pydantic AI, UUID nguồn giả, trường trang tự bịa, provider lỗi | **PASS mock**, không gọi AI thật |
| Model chỉ có một định nghĩa; khớp migration từng cột/default/constraint/index | **PASS offline**, không kết nối DB |
| `npm.cmd run test:flashcards` | **5 passed**, service thật qua HTTP fixture và snapshot retry |
| `npm.cmd run test:api` | **5 passed**, transport hiện có |
| `npm.cmd run lint`, `npx.cmd tsc --noEmit` | **PASS** |
| Expo web export | **PASS** |
| Expo Android export | **PASS**, tạo bundle; chưa chạy trên điện thoại |
| Python compileall / pip check | **PASS** / No broken requirements found |
| PostgreSQL integration | **NOT TESTED**: 19 bài bị skip an toàn vì chưa có database test riêng |
| Trạng thái migration trên database ứng dụng | **NOT VERIFIED**: audit chỉ đọc lỗi kết nối |
| AI thật | **NOT TESTED**, chưa cho phép phát sinh chi phí |
| Lật thẻ/điều hướng trên điện thoại Expo Go Android/iOS | **NOT TESTED** |

Database bộ nhớ là SQLite fixture riêng cho pytest, có adapter Vector/JSONB tối thiểu. App vẫn dùng PostgreSQL. Kết quả cục bộ không chứng minh hành vi khóa đồng thời, FK hay migration online trên PostgreSQL. Kiểm thử frontend mới kiểm tra HTTP/service và snapshot, không thay cho kiểm thử thao tác màn hình trên thiết bị. Không chạy lại Chrome/CDP trong lượt này; hạn chế kiểm tra UI trước đó vẫn chưa được giải quyết.

## 7. Phần còn thiếu hoặc bị chặn

1. Database test riêng chưa cấu hình; cần target đã xác nhận và có đúng migration để chạy integration ghi dữ liệu.
2. Kết nối chỉ đọc database ứng dụng chưa thành công; không xác nhận migration đã/chưa áp dụng ở target đó hoặc ở database khác.
3. Chưa kiểm tra Expo Go/điện thoại và tương tác lật thẻ thực tế. Build chỉ xác minh bundling.
4. AI thật và chất lượng đề xuất chưa thử; giữ các cờ AI false khi chưa được phép.
5. Source hiện chưa có luồng tạo/làm Quiz; thống kê chỉ hoạt động với QuizResult thật đã có. Không tự thêm dữ liệu mẫu để lấp dữ liệu rỗng.

## 8. Chạy trên Expo Go

Theo [hướng dẫn Flashcard](FLASHCARDS_GUIDE.md) và [chuẩn bị DB test](TEST_DATABASE_SETUP.md). Không thay DATABASE_URL production để chạy tests. Không gửi URL/key/password trong chat.

Sau khi target test và migration được xác minh/duyệt (không chạy lệnh upgrade khi chưa rõ trạng thái):

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-flashcards
$env:FLASHCARDS_ENABLED='true'
$env:FLASHCARDS_AI_ENABLED='false'
$env:AI_ENABLED='false'
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000
```

Chỉ chạy server khi preflight đạt. Terminal Expo riêng:

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://<IP_WIFI_CUA_MAY_TINH>:18000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:18000'
npx.cmd expo start --clear
```

Điện thoại cùng Wi-Fi, Expo Go tương thích SDK 58. Đăng nhập test → Ôn tập → tạo bộ → thêm thẻ → lật → đánh giá → kiểm tra lịch sử và thẻ đến hạn. Sửa thẻ với topic/nguồn, thử retry khi mạng lỗi, đăng nhập tài khoản B để xác minh không truy cập dữ liệu A. Thống kê rỗng khi chưa có kết quả Quiz hợp lệ. Tất cả thao tác ghi thử chỉ dùng DB test.

Không cần API key cho luồng thủ công. Việc bật Flashcard chỉ bật sau khi schema sẵn sàng; phê duyệt schema không đồng nghĩa cho phép gọi AI tính phí.
