# StudyAI — Giai đoạn 6: AI RAG

Ngày 30/11/2026. **Đánh giá: PARTIAL.** Đã hoàn thiện code và kiểm thử cục bộ bằng mock AI. Chưa có database test để chạy các bài ghi PostgreSQL; chưa gọi AI thật hoặc kiểm tra Expo Go. Không tuyên bố Giai đoạn 4/5 hay toàn bộ RAG PASS dựa trên unit tests.

## 1. Kiểm tra điều kiện và chức năng triển khai

Đã đọc code Auth, dependency JWT, model/migration, CRUD môn/tài liệu, upload/download và pypdf/chunking, toàn bộ dịch vụ RAG và màn hình chat đang có. Tái sử dụng các phần đã tồn tại; không viết lại Authentication hoặc thay luồng bằng dữ liệu mẫu.

- Authentication có kiểm thử băm mật khẩu, token và API bảo vệ cục bộ. Kiểm thử đăng ký/đăng nhập/refresh trên database riêng hiện **NOT TESTED** vì `backend/.env.test` chưa có TEST_DATABASE_URL.
- Giai đoạn 5 có CRUD, kiểm tra quyền sở hữu, upload PDF, trích xuất text và mở/tải PDF; kiểm thử parser thật và API transport cục bộ đạt. CRUD trên Neon test, luồng qua restart backend và thao tác điện thoại vẫn **NOT TESTED**. Xem [báo cáo Giai đoạn 5](PHASE_5_VERIFICATION_2026_11_30.md).
- Bổ sung API xử lý lại PDF đã lưu theo cách idempotent: khi đã có chunks, giữ nguyên chunk ID/text/vector để không phá trích dẫn hoặc tạo trùng. File chưa có chunks được pypdf trích xuất, lưu trang và trạng thái ready/failed; không OCR. `processing` nằm trong transaction đồng bộ, không phải job nền có tiến độ theo thời gian thực.
- Chuẩn hóa Unicode NFC cho văn bản tiếng Việt, bỏ ký tự NUL/BOM, gom whitespace. Chunk mặc định 1.200 ký tự, overlap 150; giữ thứ tự và số trang. Overlap là chủ đích, khác với tạo trùng record khi xử lý lại.
- Embedding theo batch; chỉ xử lý chunks thiếu embedding. Mỗi request index tối đa một batch theo `AI_EMBEDDING_BATCH_SIZE` (mặc định 32), trả số đoạn đã xong/tổng số. Bấm tiếp nếu chưa hoàn tất; không tự tạo lại vector đã có.
- Kiểm tra số lượng/dimension/giá trị hữu hạn và vector khác zero. Sai dimension đã lưu bị từ chối 409, không ghi đè.
- Truy xuất cosine bằng pgvector, luôn giới hạn user + môn/tài liệu + trạng thái ready. Có ngưỡng khoảng cách mặc định 0,7, top-k 6 và tối đa 12.000 ký tự văn bản nguồn. Ngưỡng là cấu hình khởi điểm, cần đánh giá lại bằng câu hỏi tiếng Việt thật.
- Lưu hội thoại/câu hỏi/câu trả lời/cited_chunk_ids trong schema hiện tại. Khóa dòng khi tiếp tục hội thoại và index để tuần tự hóa thay đổi cùng đối tượng. Gán thời gian user trước assistant để tránh đảo thứ tự do timestamp transaction giống nhau.
- PDF được coi là dữ liệu không đáng tin; không cấp công cụ thực thi mã/URL cho mô hình. Chỉ nhận citation ID nằm trong các chunks đã truy xuất. Thiếu citation hợp lệ hoặc có ID giả thì trả thông báo chưa đủ căn cứ. Không tìm được nguồn qua ngưỡng thì không gọi chat, nhưng vẫn cần embedding câu hỏi.
- Timeout/429/lỗi mạng/lỗi phản hồi nhà cung cấp được chuyển thành thông báo an toàn. Không tự retry yêu cầu AI để tránh lặp chi phí. Không chuyển tiếp API key qua HTTP redirect.
- AI mặc định tắt bằng `AI_ENABLED=false`; key đơn lẻ không bật gọi dịch vụ. Endpoint trạng thái không trả key hoặc chuỗi database.

## 2. Kiến trúc và schema

```mermaid
flowchart LR
  PDF[PDF riêng của sinh viên] --> Parse[pdf_processing: pypdf]
  Parse --> Chunks[text_chunking: NFC và overlap]
  Chunks --> DB[(documents và document_chunks)]
  DB --> Index[embeddings: chỉ đoạn thiếu vector]
  Index --> Provider[ai_provider: cổng bật AI và timeout]
  Provider --> DB
  Q[Câu hỏi có JWT và phạm vi] --> RAG[rag_chat]
  RAG --> Retrieval[vector_retrieval: lọc owner và cosine]
  Retrieval --> DB
  RAG --> Provider
  RAG --> History[conversation_history]
  History --> Saved[(conversations và messages)]
```

`documents` có user_id, subject_id, storage_path, page_count, status và processing_error. `document_chunks` có document_id, user_id, chunk_index, text, page_start/page_end và `embedding vector` không ấn định dimension; ràng buộc unique `(document_id, chunk_index)` và FK owner composite được giữ nguyên. `conversations` bắt buộc document_id/user_id; hội thoại theo môn dùng tài liệu neo thuộc user, phạm vi được lưu bằng một message role system có prefix riêng. Message system này không hiển thị trong lịch sử chat và không được gửi như chỉ dẫn cho AI. `messages` có role, content và cited_chunk_ids UUID array.

Không thay schema hoặc migration `20261127_0001`, không tạo index hay chạy DDL. SHA-256 migration giữ nguyên `ecc0200924e708d998cecf28697c2c97809344d209cafe147b91239985c245aa`.

**Đề xuất migration trong tương lai, chưa tạo/chạy:** bổ sung provenance embedding gồm provider/model/dimension/version hoặc profile_id để phân biệt các mô hình có cùng dimension, rồi mới xem xét HNSW partial/expression index theo profile và dimension. Hiện exact search đủ cho khởi đầu; pgvector cho phép cột vector không dimension nhưng index cần các hàng cùng dimension. [Tài liệu pgvector](https://github.com/pgvector/pgvector#can-i-store-vectors-with-different-dimensions-in-the-same-column).

**Giới hạn quan trọng:** schema hiện không ghi tên mô hình cho từng vector. Kiểm tra dimension không phát hiện được đổi model có cùng số chiều. Không đổi provider/model/dimension sau khi đã index; nếu có dữ liệu embedding cũ không rõ nguồn, phải xác minh trước khi bật AI. Không tự reset/re-embed dữ liệu đó. Chưa triển khai quản lý nhiều embedding profile.

## 3. API

Tất cả yêu cầu đăng nhập bằng Bearer access token; dữ liệu khác chủ trả 404, thiếu/sai token trả 401.

| Method | Endpoint | Chức năng |
|---|---|---|
| GET | `/chat/status` | **Mới:** trạng thái bật/cấu hình và model; không lộ key, không gọi AI |
| POST | `/documents/{id}/process` | **Mới:** chuẩn bị text/chunks idempotent từ PDF đã lưu, không gọi AI |
| POST | `/documents/{id}/index` | Hoàn thiện API sẵn có: tạo một batch embedding còn thiếu |
| POST | `/chat/ask` | Hỏi theo document_id, subject_id hoặc tiếp tục conversation_id |
| GET | `/chat/conversations` | Danh sách hội thoại của user, limit/offset |
| GET | `/chat/conversations/{id}` | Lịch sử câu hỏi/trả lời và nguồn trang |

Body `/chat/ask` chọn đúng một phạm vi:

```json
{"question":"Khái niệm chính trong tài liệu là gì?","document_id":"<UUID của tài liệu thuộc tài khoản>"}
```

Tiếp tục hội thoại gửi question + conversation_id, không gửi phạm vi mới. Tài liệu chưa ready/chưa đủ embedding trả 409; input sai 422; provider rate limit 429; timeout 504; AI tắt/thiếu cấu hình/kết nối lỗi trả 503. Phản hồi chat có conversation_id, answer, citations (chunk_id, document_id, tên PDF và trang). Không ghi turn dang dở khi provider lỗi.

## 4. Mô hình đề xuất, chưa kích hoạt

- **Embedding:** `text-embedding-3-small`, **1.536 chiều**. Là lựa chọn khởi điểm chi phí thấp cho dữ liệu đa ngôn ngữ; chất lượng tiếng Việt của tài liệu đồ án cần đánh giá thực tế, chưa đo được. Giá niêm yết khi kiểm tra là 0,02 USD/triệu token đầu vào. [Thông tin model](https://developers.openai.com/api/docs/models/text-embedding-3-small), [dimension mặc định](https://developers.openai.com/api/docs/guides/embeddings), [đánh giá đa ngôn ngữ MIRACL](https://openai.com/index/new-embedding-models-and-api-updates/).
- **Chat:** đề xuất `gpt-6-luna` qua Responses API, reasoning none, tối đa 1.200 output tokens, store=false. Giá niêm yết khi kiểm tra: input 0,10 USD và output 0,50 USD/triệu token theo Standard; cần xem lại giá trước khi dùng. [Tài liệu model và giá](https://developers.openai.com/api/docs/models/gpt-6-luna).
- `gpt-4o-mini` trong source trước đây đã được tài liệu hiện tại đánh dấu deprecated; cấu hình mặc định code/mẫu chuyển sang đề xuất trên, **không sửa backend/.env đang dùng**. Adapter chat_completions cũ còn có thể chọn bằng AI_CHAT_API=chat_completions cho model tương thích; không bảo đảm mọi model nhận cùng tham số.
- Không có dịch vụ trả phí nào được kích hoạt, không gọi API thật trong đợt triển khai này. Model/key/chi phí vẫn cần chủ dự án xác nhận. Không đưa key sang frontend. Chỉ gửi PDF đến nhà cung cấp sau khi đã đồng ý.

## 5. File tạo/chỉnh sửa trong đợt Giai đoạn 6

| File | Thay đổi |
|---|---|
| `backend/app/core/config.py`, `backend/.env.example` | Cổng bật AI, Responses adapter/model đề xuất, ngưỡng cosine |
| `backend/app/services/ai_provider.py` | Chặn AI chưa bật, Responses API, kiểm tra phản hồi/vector, không redirect key |
| `backend/app/services/vector_retrieval.py` | Ngưỡng liên quan, kiểm tra dimension/norm và giới hạn nguồn |
| `backend/app/services/rag_chat.py` | Xác minh citations, lock index, batch giới hạn, đếm tiến độ đúng |
| `backend/app/services/conversation_history.py` | Lock hội thoại khi tiếp tục và thứ tự thời gian hai message |
| `backend/app/services/text_chunking.py` | Unicode NFC |
| `backend/app/services/document_processing.py` | **Mới:** xử lý PDF đã lưu không tạo trùng chunks |
| `backend/app/api/chat.py`, `backend/app/schemas/chat.py` | Trạng thái AI có authentication |
| `backend/app/api/documents.py` | Endpoint process |
| `backend/tests/test_rag_services.py` | Cập nhật ca kiểm thử theo quy tắc citations/dimension |
| `backend/tests/test_rag_safety.py` | **Mới:** mock AI, lỗi provider, ngưỡng/context, guard chi phí, hội thoại, chunk idempotency |
| `backend/tests/test_neon_rag.py` | **Mới:** integration pgvector/lịch sử/quyền A/B, chỉ TEST database, mock AI |
| `mobile-rn/src/services/chat.ts` | API trạng thái AI |
| `mobile-rn/src/services/library.ts` | API process PDF |
| `mobile-rn/src/features/chat/ChatScreen.tsx` | Trạng thái AI, khóa thao tác khi đang gửi, loading mở lịch sử, tải thêm môn, nguồn mở màn hình PDF |
| `mobile-rn/src/features/library/screens/DocumentDetailScreen.tsx` | Thử xử lý PDF, tiến độ batch, chỉ cho index khi AI bật/có cấu hình |
| `docs/PHASE_6_RAG_REPORT.md`, `README.md` | Báo cáo/hướng dẫn hiện tại |

Các file `embeddings.py`, phần PDF upload/Auth và routes Expo có sẵn được tái sử dụng. Không commit/push; không thay DATABASE_URL/secret thật hay biến môi trường Windows. Artifact web/Android export nằm trong thư mục build đã ignore.

## 6. Kết quả kiểm thử

| Kiểm tra | Kết quả |
|---|---|
| Toàn bộ pytest với warnings thành lỗi, bật opt-in integration | **74 passed, 15 skipped**; 15 bài ghi DB bị chặn vì chưa có TEST_DATABASE_URL |
| API transport frontend | **5 passed** trên HTTP fixture cục bộ |
| Lint và TypeScript | **PASS** |
| Export web | **PASS** |
| Export Android | **PASS**, tạo bundle; chưa chạy trên thiết bị |
| Python compileall và pip check | **PASS** |
| PDF text thật và PDF trắng/hỏng | **PASS** bằng pypdf cục bộ |
| Batch/dimension/NaN/zero vector, idempotency, citations, no-evidence, lỗi AI | **PASS** bằng mock, không gọi AI thật |
| Lưu vector, truy vấn cosine, lưu/đọc hội thoại, quyền A/B trên PostgreSQL | **NOT TESTED**, thiếu TEST_DATABASE_URL; đã có tests opt-in |
| Authentication và CRUD/PDF end-to-end trên test branch | **NOT TESTED**, cùng điều kiện database test |
| Lập chỉ mục/chat với nhà cung cấp AI thật | **NOT TESTED**, chưa được phép phát sinh phí |
| Expo Go Android/iOS | **NOT TESTED**, chưa chạy trên thiết bị |

Mock/session giả xác minh logic; không được coi là bằng chứng vector/hội thoại đã ghi thành công trên Neon. Bản dựng Android không phải thử nghiệm Expo Go.

## 7. Giới hạn còn lại

1. Thiếu database test riêng. Cần tạo/xác nhận branch theo [hướng dẫn](TEST_DATABASE_SETUP.md), không sửa production DATABASE_URL để vượt guard.
2. Chưa phê duyệt model, cung cấp API key và đồng ý chi phí; không chạy AI thật chỉ vì có key.
3. Chưa đo chất lượng tiếng Việt, ngưỡng relevance, tính đúng đắn nội dung câu trả lời. Kiểm tra citation ID chỉ bảo đảm tham chiếu có trong context, không tự chứng minh mọi câu trả lời đều đúng hay loại bỏ hoàn toàn prompt injection. Cần bộ câu hỏi kiểm chứng trên PDF thật.
4. Chưa provenance/index vector nhiều model; đề xuất migration phải được thống nhất riêng, không áp dụng trong giai đoạn này.
5. Xử lý đồng bộ, khóa document/hội thoại có thể chờ trong thời gian gọi AI; ứng dụng nhỏ hiện tại chấp nhận được, triển khai nhiều người dùng cần hàng đợi và giới hạn tần suất/chi phí theo tài khoản. Chưa có quota chi phí theo user.
6. Chưa streaming, OCR, Quiz AI, RAG agent thực thi công cụ hay object storage cloud. Các phần này không được giả lập trong luồng sử dụng.

## 8. Hướng dẫn chạy trên Expo Go

Chuẩn bị database test theo [TEST_DATABASE_SETUP.md](TEST_DATABASE_SETUP.md), điền tại `backend/.env.test` và chạy preflight. Không gửi key/connection string vào chat. Khi chưa bật AI vẫn chạy được Auth, môn/PDF và giao diện trạng thái AI tắt.

Terminal backend:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000
```

Nếu preflight chưa đạt, dừng và sửa cấu hình test trước. Server manual chỉ dùng DB test và khóa JWT/storage test riêng.

Terminal frontend, thay IP mẫu bằng IPv4 LAN của máy tính:

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://<IP_WIFI_CUA_MAY_TINH>:18000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:18000'
npx.cmd expo start --clear
```

Điện thoại cùng Wi-Fi, dùng Expo Go tương thích SDK 58, quét QR. Đăng nhập test → tạo môn → upload PDF text → kiểm tra nội dung/trang → tab Hỏi đáp AI. Khi AI chưa bật, app hiển thị thông báo cấu hình và khóa nút gửi/index, không hiển thị câu trả lời giả. Khi đã được đồng ý cấu hình AI thật, quản trị backend đặt các biến server AI_ENABLED, AI_API_KEY, AI_CHAT_MODEL/API, AI_EMBEDDING_MODEL/DIMENSIONS phù hợp rồi restart; không lưu key vào Expo hoặc EXPO_PUBLIC_*.

**Không thực hiện bước bật AI trước khi chủ dự án đồng ý.** Khi có chấp thuận, thử từng PDF nhỏ, bấm chuẩn bị từng batch đến đủ embedding, hỏi câu có/không có trong tài liệu, bấm nguồn để xem PDF, mở lịch sử và logout/login lại. Kiểm tra tài khoản B không thấy dữ liệu A.

Chạy bộ integration dùng mock AI sau khi preflight đạt:

```powershell
cd D:\DACN2\backend
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -rs -W error
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

Các tests RAG PostgreSQL chặn network nhà cung cấp và rollback trên DB test riêng; không cần API key thật. Không có nhánh mock tự động trong API/app thông thường.

## 9. Đánh giá

**PARTIAL:** phần triển khai an toàn và kiểm thử mock đã hoàn thiện. Chỉ nâng đánh giá sau khi xác nhận Auth/PDF trên test branch, vector và lịch sử lưu/đọc đúng trên PostgreSQL, chạy AI thật với sự chấp thuận và kiểm chứng Expo Go. Không suy diễn PASS từ TypeScript/build hay kết quả mock.
