# StudyAI — Flashcard và ôn tập thông minh

> Báo cáo rà soát mới nhất: [FLASHCARDS_COMPLETION_REPORT.md](FLASHCARDS_COMPLETION_REPORT.md). Các kết quả bên dưới là lịch sử, không xác nhận trạng thái migration hiện tại.

Ngày 30/11/2026. **Trạng thái: PARTIAL — code đã triển khai, migration đang chờ duyệt và chưa áp dụng trên Neon.** Không dùng Firebase, không gọi AI thật, không reset/downgrade, không commit/push.

## 1. Kết quả kiểm tra và chức năng đã triển khai

Đã đọc Authentication, quản lý môn/PDF, RAG, các model Quiz và migration hiện có. Tái sử dụng dependency JWT, API client, refresh phiên và phong cách giao diện sẵn có.

- Auth và môn/PDF/RAG có code và các bài kiểm thử cục bộ; chưa xác nhận lại end-to-end trên Neon test hoặc Expo Go. Không coi các phần này đã PASS thực tế chỉ từ source hay build.
- Trắc nghiệm hiện có `quizzes`, `quiz_questions`, `quiz_results` nhưng **chưa có API/giao diện tạo và làm bài** trong source đang kiểm tra. Không thêm chức năng tạo Quiz AI trong đợt này. Phần thống kê đọc kết quả đã lưu, không tự sinh kết quả.
- Câu hỏi trắc nghiệm chưa có cột topic/tag. Thống kê nhóm theo môn, PDF và trang nguồn đã xác minh; không tự suy diễn chủ đề từ tên PDF. Trường topic mới của Flashcard là nhãn do người dùng tự đặt, không được giả định là chủ đề của câu trắc nghiệm.

### Flashcard thủ công và ôn tập

- Tạo/list/xem/sửa/xóa bộ thẻ theo môn hoặc một PDF thuộc môn.
- Tạo/sửa/xóa thẻ; câu hỏi, đáp án, chủ đề tự đặt, PDF/trang/đoạn nguồn tùy chọn. Không bắt người dùng bịa nguồn cho thẻ thủ công; nếu gắn nguồn, backend xác minh owner, môn, phạm vi bộ thẻ, số trang và chunk.
- Lật thẻ để xem đáp án; chỉ sau khi lật mới có các nút **Quên, Khó, Nhớ, Dễ**.
- Danh sách đến hạn dùng thời gian server UTC tại thời điểm tải, bao gồm thẻ quá hạn và thẻ mới. Hiển thị ngày giờ trên thiết bị bằng giờ địa phương.
- Lưu lịch sử từng lượt, snapshot câu hỏi, mức tự đánh giá, khoảng cách trước/sau và ngày ôn tiếp theo.
- Khóa dòng và kiểm tra version chống ghi đè giữa các phiên. Mã request idempotent giúp gửi lại cùng kết quả sau lỗi mạng mà không tăng lịch hai lần. Nếu cùng mã nhưng khác nội dung thì trả 409.
- Sửa thẻ đưa thẻ về ôn hiện tại, reset khoảng cách/lần nhớ liên tiếp, tăng version; giữ số lần quên và lịch sử cũ.
- Xóa thẻ xóa lịch sử của thẻ; xóa bộ xóa các thẻ/lịch sử trong bộ. UI có xác nhận rõ ràng. Không xóa PDF hoặc môn học cùng thao tác.
- Tất cả tài nguyên lọc user_id; tài nguyên không thuộc tài khoản trả 404, chưa đăng nhập trả 401.

### Quy tắc lịch ôn phiên bản 1

Đây là thuật toán gợi ý đơn giản, không phải SM-2/FSRS hoặc đánh giá năng lực.

| Tự đánh giá | Lịch tiếp theo tính từ lúc lưu trên server |
|---|---|
| Quên / again | 10 phút; reset repetitions về 0, tăng lapses thêm 1 |
| Khó / hard | `max(1 ngày, ceil(khoảng_cũ × 1,2))`; tăng repetitions |
| Nhớ / good | Khi repetitions=0: 1 ngày; các lần sau: `max(3 ngày, khoảng_cũ × 2)`; tăng repetitions |
| Dễ / easy | `max(4 ngày, ceil(khoảng_cũ × 2,5))`; tăng repetitions |

Mọi khoảng cách được chặn tối đa 365 ngày. Ví dụ chuỗi Nhớ từ thẻ mới: **1 → 3 → 6 → 12 ngày**; gặp Quên thì ôn lại sau 10 phút. Bộ kiểm thử dùng đồng hồ cố định để xác minh chính xác UTC, qua ngày và giới hạn.

### AI đề xuất có điều kiện

`FLASHCARDS_AI_ENABLED=false` mặc định, độc lập với bật chức năng thủ công. Cần đồng thời bật AI chung, có key server và PDF/chunks đã lập chỉ mục RAG đầy đủ. Không tự bật bất cứ cờ nào hoặc gọi nhà cung cấp trong đợt này.

Khi được đồng ý sử dụng: lấy tối đa 6 chunks trong phạm vi tài khoản/môn/PDF, tối đa context theo cấu hình RAG; yêu cầu tối đa 5 thẻ mỗi lần (UI yêu cầu 3). Nguồn ID phải có trong context, trang được gán từ metadata chunk thay vì tin trang do model tự tạo. Nội dung PDF được coi là không đáng tin, không thực thi chỉ dẫn/mã/URL. Phản hồi/nguồn không hợp lệ trả 502, không lưu thẻ.

**Đề xuất chưa tự lưu.** Người dùng kiểm tra/sửa rồi lưu từng thẻ qua API thủ công. Chưa kiểm chứng chất lượng AI thật hoặc loại bỏ hoàn toàn prompt injection; không coi ID nguồn hợp lệ là bảo đảm nội dung luôn đúng. Chỉ lấy mẫu tối đa 6 đoạn, không tuyên bố bao quát toàn bộ giáo trình.

### Phân tích phần cần ôn

- Tổng đúng/sai lấy từ score và total của các quiz_results thuộc tài khoản, có thể lọc môn.
- Phân tích chi tiết tối đa 500 lượt gần nhất. Hợp đồng answers được hỗ trợ: `{UUID_câu_hỏi: index_đáp_án_0_based}`. Entry thiếu/sai định dạng được đếm và bỏ qua; không tự chuyển đổi hoặc đoán kết quả.
- Nhóm theo môn/tài liệu/trang. Chỉ liên kết trang khi thuộc phạm vi page_count đã biết; nếu không thì hiển thị chưa có trang xác minh.
- Từ ít nhất **5 câu trả lời trong 3 lượt làm** mới có tín hiệu xu hướng. Nhóm có ít nhất 2 sai và tỷ lệ đúng <60% được gợi ý ưu tiên ôn, không kết luận sinh viên yếu/kém.
- Gợi ý tối đa 5 Flashcard cùng PDF/trang nguồn, ưu tiên ngày ôn gần nhất. Khi không có thẻ liên quan thì không tạo gợi ý giả.
- Đối chiếu chi tiết theo đáp án câu hỏi hiện có. Schema cũ chưa lưu snapshot đáp án từng câu tại thời điểm nộp, nên kết quả cũ có thể hạn chế nếu câu hỏi đã bị chỉnh sửa.

## 2. API

Tất cả yêu cầu Bearer access token. `/status` chỉ đọc cấu hình; các API khác trả 503 khi `FLASHCARDS_ENABLED=false`, không truy vấn các bảng mới.

| Method | Endpoint | Chức năng |
|---|---|---|
| GET | `/flashcards/status` | Trạng thái bật chức năng/AI |
| GET / POST | `/flashcards/decks` | Danh sách phân trang / tạo bộ |
| GET / PATCH / DELETE | `/flashcards/decks/{id}` | Xem / sửa tên, mô tả / xóa bộ có cascade thẻ và lịch sử |
| GET | `/flashcards/cards` | Danh sách; deck_id, due_only, limit, offset |
| POST | `/flashcards/decks/{id}/cards` | Tạo thẻ |
| GET / PATCH / DELETE | `/flashcards/cards/{id}` | Xem / sửa đầy đủ nội dung với expected_version / xóa thẻ |
| POST | `/flashcards/cards/{id}/reviews` | Lưu rating, expected_version, request_id |
| GET | `/flashcards/reviews` | Lịch sử, lọc card_id, phân trang |
| POST | `/flashcards/decks/{id}/suggestions` | Đề xuất AI có nguồn, chưa tự lưu |
| GET | `/flashcards/weaknesses` | Tổng đúng/sai và nhóm cần ôn, lọc subject_id |

Lỗi: 401 chưa đăng nhập; 404 không có tài nguyên/quyền; 409 xung đột version hoặc FK; 422 input/nguồn sai; 503 feature/AI đang tắt hoặc DB chưa sẵn sàng. Lỗi AI dùng cơ chế hiện có (429 rate limit, 504 timeout…). Client không được tự truyền user_id hoặc ngày ôn để thay lịch server.

## 3. File tạo/chỉnh sửa

**Backend mới:**

- `app/models/flashcards.py`
- `app/schemas/flashcards.py`
- `app/services/flashcards.py`
- `app/services/spaced_repetition.py`
- `app/services/learning_statistics.py`
- `app/api/flashcards.py`
- `migrations/versions/20261130_0002_flashcards.py`
- `scripts/upgrade_flashcards_test.py`
- `tests/test_flashcards.py`
- `tests/test_neon_flashcards.py`

**Backend chỉnh:** `app/models/__init__.py`, `app/api/router.py`, `app/core/config.py`, `.env.example`, `migrations/env.py` (nhận connection truyền từ công cụ test, không đổi logic URL mặc định), `testing/database.py`, các script preflight/test server/restart, `tests/test_database.py`, `tests/test_testing_safety.py`, fixture `tests/test_neon_auth_integration.py`. Test helper nhận cả revision cũ 10 bảng và revision mới 13 bảng, kiểm tra đúng revision/số bảng, không tự chạy DDL.

**Frontend mới:** `src/services/flashcards.ts`; `src/features/flashcards/{components,DeckListScreen,DeckDetailScreen,ReviewScreen,HistoryScreen,WeaknessScreen}.tsx`; routes `src/app/(tabs)/flashcards.tsx`, `src/app/flashcards/decks/[id].tsx`, `review.tsx`, `history.tsx`, `weaknesses.tsx`; script kiểm tra trình duyệt `scripts/browser-flashcard-test.mjs` dùng HTTP fixture riêng.

**Frontend chỉnh:** `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`. Không thêm thư viện native, không thay framework hoặc cách lưu token.

**Tài liệu:** báo cáo này, [đề xuất migration](FLASHCARDS_MIGRATION_REVIEW.md), README. Artifact test/build nằm trong các thư mục đã ignore. Không sửa file `.env` thật hoặc in secret.

## 4. Migration cần duyệt

Revision đề xuất **`20261130_0002`**, nối từ `20261127_0001`. **Chưa áp dụng lên bất kỳ Neon database nào trong đợt này.**

| Bảng mới | Nội dung |
|---|---|
| flashcard_decks | Owner, môn, PDF tùy chọn, tên/mô tả, timestamps |
| flashcards | Nội dung, topic tự đặt, nguồn, lịch ôn/counters/version |
| flashcard_reviews | Lượt ôn, snapshot câu hỏi, mức nhớ, lịch trước/sau, idempotency key |

Thêm 3 bảng và 5 index thường; giữ nguyên 10 bảng cũ, không thêm vector/index vector. FK composite kiểm tra owner. Môn/PDF có bộ thẻ hoặc nguồn đang được dùng sẽ bị chặn xóa bởi RESTRICT; cần xử lý các thẻ/bộ thẻ liên quan trước. Xóa bộ/thẻ là hành động chủ động có xác nhận, cascade chỉ trong dữ liệu Flashcard của bộ/thẻ.

Migration cũ giữ nguyên SHA-256 `ecc0200924e708d998cecf28697c2c97809344d209cafe147b91239985c245aa`. Downgrade migration mới chủ động từ chối thao tác xóa bảng. Xem [cấu trúc, tác động và quy trình duyệt](FLASHCARDS_MIGRATION_REVIEW.md).

## 5. Kết quả kiểm thử thực tế

| Kiểm tra | Kết quả |
|---|---|
| Toàn bộ backend với warnings thành lỗi, bật integration opt-in | **93 passed, 19 skipped**; 19 bài PostgreSQL bị chặn vì thiếu TEST_DATABASE_URL |
| Nhóm Flashcard cục bộ | **17 passed**, logic thuần + HTTP/SQL trên SQLite test trong bộ nhớ |
| CRUD, version, retry không tạo trùng, lịch sử, due filter, quyền A/B | **PASS cục bộ** |
| Thống kê từ kết quả thật đã seed trong DB test bộ nhớ | **PASS cục bộ**: số đúng/sai, thiếu chi tiết, trang nguồn, gợi ý thẻ và lọc chủ tài khoản |
| AI đề xuất/chặn AI/nguồn giả/lỗi provider | **PASS mock**; không có lời gọi AI thật |
| Migration PostgreSQL SQL offline | **PASS**: 3 CREATE TABLE, FK/index, không sửa bảng cũ hoặc DROP |
| TypeScript và lint | **PASS** |
| Web export và Android export | **PASS**, không đồng nghĩa chạy Expo Go |
| API transport frontend hiện có | **5 passed**, HTTP fixture cục bộ |
| Chrome thao tác lật thẻ | **NOT TESTED**: script fixture không đi qua được bước CDP Page.enable do timeout; chưa đủ bằng chứng về hành vi UI |
| PostgreSQL Flashcard/weakness integration | **NOT TESTED**: thiếu TEST_DATABASE_URL và migration test được duyệt |
| AI thật / Expo Go Android, iOS | **NOT TESTED** |

SQLite chỉ dùng trong pytest: fixture tạo database trong bộ nhớ riêng, bật FK, có adapter kiểm thử tối thiểu cho Vector/JSONB. Ứng dụng thực tế vẫn PostgreSQL/pgvector. Các tests này **không** xác nhận tương đương toàn bộ hành vi PostgreSQL, khóa đồng thời hay migration online. Không kết nối/ghi dữ liệu kiểm thử production, kể cả rollback.

## 6. Những phần chưa hoàn tất và cần phê duyệt

1. Duyệt migration mới trước khi áp dụng. Thử trên database/Neon branch test riêng trước; chưa triển khai production.
2. Chạy PostgreSQL integration và xác minh constraint, lịch ôn, thống kê khi có schema test mới.
3. Kiểm tra lật thẻ, nhập liệu, retry mạng và điều hướng trên Expo Go/điện thoại thật; kiểm tra Chrome sau khi kênh CDP hoạt động.
4. Chưa triển khai chức năng tạo/làm bài trắc nghiệm; thống kê sẽ rỗng khi chưa có quiz_results hợp lệ. Không tự seed dữ liệu mẫu vào môi trường dùng thật.
5. AI đề xuất chỉ có mock tests; cần đồng ý gửi nội dung PDF/chi phí và cấu hình backend để chạy thật. Giữ `FLASHCARDS_AI_ENABLED=false` khi chưa được đồng ý.
6. Chưa thông báo push, đồng bộ ôn offline, biểu đồ dài hạn hoặc thuật toán thích nghi nâng cao. Lịch hiện tại dựa trên tự đánh giá đơn giản.

## 7. Chạy và kiểm tra trên Expo Go

**Hiện tại chưa chạy migration:** bạn vẫn chạy app/Backend như trước; tab Ôn tập hiển thị thông báo chờ bật chức năng, không tạo số liệu mẫu và không làm lỗi Auth/PDF.

Sau khi duyệt và có database test riêng, làm theo [hướng dẫn migration](FLASHCARDS_MIGRATION_REVIEW.md). Preflight và server test:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-flashcards
$env:FLASHCARDS_ENABLED='true'
$env:FLASHCARDS_AI_ENABLED='false'
$env:AI_ENABLED='false'
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000
```

Chỉ chạy server khi preflight đạt. Các biến trên chỉ ở terminal này, không sửa PATH hoặc biến Windows lâu dài. Không bật tính năng trước khi schema đã được duyệt/áp dụng.

Terminal frontend:

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://<IP_WIFI_CUA_MAY_TINH>:18000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:18000'
npx.cmd expo start --clear
```

Thay IP mẫu bằng IPv4 LAN của máy tính, điện thoại cùng Wi-Fi, Expo Go tương thích SDK 58. Đăng nhập tài khoản test → Ôn tập → tạo bộ theo môn/PDF → thêm thẻ → Ôn tập hôm nay → lật thẻ → chọn mức nhớ → xem lịch sử. Thử sửa thẻ, xóa có xác nhận và đăng nhập tài khoản B để kiểm tra phân quyền. Dữ liệu thử chỉ trên DB test.

Tab Điểm cần ôn lấy kết quả đã lưu; chưa có kết quả thì hiển thị rỗng. PDF/trang là nguồn xác minh, không phải nguồn do AI tự đặt. Không cần API key cho tất cả luồng thủ công trên.
