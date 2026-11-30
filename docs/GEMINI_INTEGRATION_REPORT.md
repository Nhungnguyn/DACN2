# StudyAI — tích hợp Gemini, 30/11/2026

## Kết luận

**PASS ở mức mã nguồn và kiểm thử mock. AI thật: NOT TESTED.** Backend đã chọn Gemini qua `.env`, giữ `AI_ENABLED=false`. Chưa gọi Google/OpenAI thật. Chưa có giá trị `GEMINI_API_KEY` trong `.env` backend tại lúc kiểm tra. Không có khóa AI/database nhạy cảm trong các mục cấu hình frontend đã kiểm tra.

Không tải model về máy. Đã cài SDK Python chính thức `google-genai==2.33.0` vào virtualenv backend. Chỉ backend giữ key và giao tiếp Gemini Developer API; frontend tiếp tục gọi API FastAPI cũ với JWT. Giữ adapter OpenAI, bổ sung lựa chọn mock offline rõ ràng.

## Code đã thay đổi

| File | Thay đổi |
|---|---|
| `backend/app/core/config.py` | Provider selector, cấu hình Gemini, các thuộc tính model/dimension/configured theo provider |
| `backend/app/services/ai_provider.py` | Dispatch Gemini/OpenAI/mock; embedding có task type |
| `backend/app/services/gemini_provider.py` (mới) | SDK chính thức; chat JSON, system instruction, document/query embedding, chuẩn hóa L2, timeout, chặn kết quả dở dang, lỗi an toàn |
| `backend/app/services/embeddings.py` | Truyền task type, kiểm tra dimension provider đang chọn |
| `backend/app/services/rag_chat.py` | Query dùng RETRIEVAL_QUERY, kiểm tra metadata model trước indexing, lưu dấu nhận diện khi tạo vector |
| `backend/app/services/vector_retrieval.py` | Dùng dimension hiệu lực và xác minh model trước cosine retrieval |
| `backend/app/services/embedding_identity.py` (mới) | Metadata riêng tư dưới storage để không trộn model, kể cả khi cùng chiều |
| `backend/app/services/document_summary.py` | Ghi/so sánh model và API hiệu lực để không trộn tác vụ giữa các provider |
| `backend/app/api/chat.py` | Status lấy key/model/dimension theo provider, không trả secret |
| `backend/requirements.txt` | Pin SDK đã kiểm thử |
| `backend/.env.example`, `backend/.env` | Các mục Gemini; file thật vẫn tắt AI, không sao chép secret sang frontend |
| `backend/scripts/check_embedding_schema.py` (mới) | Audit catalog và SELECT vector/cosine chỉ đọc, không in chuỗi kết nối |
| `backend/tests/test_gemini_provider.py` (mới) | 24 test, gọi SDK thực qua HTTP giả lập |
| `backend/tests/conftest.py` (mới) | Tách provider test khỏi `.env` thật, chặn HTTP AI thật |
| `backend/tests/test_rag_services.py`, `test_rag_safety.py`, `test_neon_rag.py` | Cập nhật mock task type và fixture metadata model |
| `README.md`, báo cáo này | Cấu hình và hướng dẫn kiểm chứng |

Không sửa source React Native: hợp đồng API không đổi, status trả đúng model Gemini để các màn hình hiện có sử dụng. Dependencies frontend giữ nguyên. Không sửa migration, không commit/push Git.

## Pipeline và tham số

PDF → pypdf → chunk theo trang → `embed_content` với `RETRIEVAL_DOCUMENT` → chuẩn hóa L2 → pgvector → query embedding với `RETRIEVAL_QUERY` → cosine retrieval trong phạm vi chủ sở hữu → `generate_content` → JSON và nguồn được backend kiểm tra → lịch sử/câu trả lời.

- Chat dùng `gemini-2.5-flash`, `GenerateContentConfig(system_instruction=..., response_mime_type='application/json', max_output_tokens=8192)`; không gửi `reasoning`, `max_tokens`, `response_format` của OpenAI. Không bật tools, tìm kiếm web hoặc fallback model/provider.
- Embedding dùng `gemini-embedding-001`, `EmbedContentConfig(task_type=..., output_dimensionality=768)`. Model này giới hạn 2.048 token đầu vào. Chunk hiện có mặc định 1.200 ký tự; đầu vào quá giới hạn có thể bị từ chối, không giả vờ lập chỉ mục thành công. Phản hồi có metadata báo truncated sẽ bị từ chối.
- Không dùng `auto_truncate` vì SDK Developer API hiện tại không hỗ trợ tham số đó. Không tải tokenizer/model về máy.
- Vector phải hữu hạn, khác zero, đúng số chiều và số lượng. Vector 768 chiều được chuẩn hóa L2 theo hướng dẫn Google.
- SDK client tạo theo từng tác vụ, đóng sau dùng; timeout tính bằng milliseconds, `retry_options.attempts=1`. Khi 429 trả lỗi quota, không tự retry hoặc chuyển OpenAI. Lỗi không đưa key/response nội bộ của provider ra client.
- RAG vẫn kiểm tra JWT, owner, trạng thái PDF, toàn bộ embedding đã sẵn sàng, dimension và nguồn chunk. Không có nguồn hoặc trích dẫn không hợp lệ thì trả thông báo chưa đủ thông tin. Các kiểm tra nguồn không bảo đảm chất lượng suy luận của AI thật.
- Tóm tắt/Quiz/Flashcard đang dùng chung adapter chat, nên gọi Gemini khi tính năng được bật và đủ điều kiện; không tự bật cờ Flashcard hoặc lộ trình. Các tính năng riêng vẫn chịu điều kiện migration/feature flag cũ.
- `AI_PROVIDER=mock` sinh vector xác định offline và trả JSON chẩn đoán RAG không có trích dẫn; không giả lập nội dung học liệu thật. Test summary/Quiz dùng fixture riêng đúng schema. Mock không phải mô hình có chất lượng ngữ nghĩa.

Tài liệu chính thức: [SDK Python](https://googleapis.github.io/python-genai/), [embedding và chuẩn hóa](https://ai.google.dev/gemini-api/docs/embeddings), [giới hạn gemini-embedding-001](https://ai.google.dev/gemini-api/docs/models/gemini-embedding-001).

## PostgreSQL: đã kiểm tra chỉ đọc

Trên database ứng dụng đang cấu hình:

- Extension pgvector: **0.8.7**.
- Kiểu cột `document_chunks.embedding`: **vector**, không phải vector(n) cố định.
- Không có vector non-null tại thời điểm kiểm tra. Không đọc nội dung tài liệu hoặc in ID/tài khoản.
- SELECT ép kiểu vector 768 chiều: **PASS**; norm gần 1 và cosine distance với chính vector gần 0: **PASS**.
- Không tạo bảng, không INSERT/UPDATE/DELETE, không migration hoặc downgrade. **Không cần thay đổi database cho 768 chiều.** Chưa chạy luồng ghi/lấy vector end-to-end trên database test riêng.

Schema hiện chưa có cột model embedding. Để giữ schema nguyên trạng, bản phát triển dùng metadata tại `STORAGE_DIR/.embedding-identities/<owner>/<document>.json`: profile provider/model/dimension, dấu băm endpoint khi cần và dấu băm text + vector float32 của từng chunk. Không chứa API key. Trước khi truy xuất hoặc nối batch, metadata phải khớp; vector cũ không có metadata hoặc metadata bị mất sẽ nhận 409, không bị ghi đè hoặc suy đoán model theo số chiều.

Metadata cần được sao lưu và chia sẻ cùng storage backend khi dùng nhiều máy. Mất metadata sẽ tạm chặn RAG để tránh trộn model. Đây là giải pháp cho lưu trữ phát triển hiện có; nếu triển khai nhiều backend với storage riêng, cần đề xuất schema provenance bền vững trong PostgreSQL và xin duyệt migration riêng. Lượt này không tạo migration. Thay provider/model/dimension về sau cần dùng tài liệu mới hoặc duyệt kế hoạch reindex, không tự xóa vector cũ.

## `.env` cần thiết

Chỉ chỉnh `D:\DACN2\backend\.env`, không đặt key ở `mobile-rn/.env`:

```dotenv
AI_PROVIDER=gemini
AI_ENABLED=false
GEMINI_API_KEY=
GEMINI_CHAT_MODEL=gemini-2.5-flash
GEMINI_EMBED_MODEL=gemini-embedding-001
GEMINI_EMBED_DIMENSION=768
```

Điền key Google AI Studio vào dòng trống ngay trên máy. Không dán key vào chat và không đưa key vào biến `EXPO_PUBLIC_*`. Không thay `DATABASE_URL`, JWT secret hoặc các biến OpenAI cũ. Các biến `AI_CHAT_MODEL`, `AI_EMBEDDING_MODEL`, `AI_CHAT_API` chỉ còn điều khiển adapter OpenAI; khi chọn Gemini phải dùng các mục `GEMINI_*` ở trên. `AI_EMBEDDING_BATCH_SIZE` và `AI_TIMEOUT_SECONDS` vẫn là giới hạn chung.

Chưa thể suy ra Free Tier chỉ từ API key. Backend không có cơ chế ép tài khoản billing thành Free Tier. Chủ dự án cần xác minh project/quota/billing trên Google AI Studio và xác nhận đồng ý chạy thử trước khi bật `AI_ENABLED=true` hoặc nhờ Codex gọi thật. Hết quota chỉ báo lỗi, không tự mua quota hoặc đổi provider.

**Lưu ý model tại ngày kiểm tra:** [trang Google về gemini-2.5-flash](https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash) ghi model đã deprecated, API hiện giới hạn người dùng cũ và từ 01/12/2026 có chuyển hướng sang model khác với bảng giá tương ứng. Code giữ đúng model người dùng yêu cầu, không tự đổi tên. Cần xác minh model còn dùng được cho tài khoản và Free Tier trước khi thử thật. Nếu cần model khác, quyết định rõ rồi sửa `GEMINI_CHAT_MODEL`; không xem việc chuyển hướng của Google là bảo đảm miễn phí.

## Kết quả kiểm thử thực tế

| Kiểm tra | Kết quả |
|---|---|
| Toàn bộ backend `pytest -q -rs -Werror` | **PASS: 160**, **SKIPPED: 23** vì chưa có TEST_DATABASE_URL cho branch test riêng |
| Riêng Gemini provider qua SDK + HTTP mock | **PASS: 24** |
| Rerun Gemini và RAG sau chỉnh sửa cuối | **PASS: 59** |
| Frontend test:api / test:flashcards / test:study / test:learning | **PASS: 20** |
| TypeScript `tsc --noEmit` | **PASS** |
| Expo lint | **PASS** |
| pip check và Python compileall | **PASS** |
| Vector serializer float32 và SQL cosine có điều kiện owner | **PASS**, test offline |
| Neon catalog + SELECT 768 chiều/cosine chỉ đọc | **PASS** |
| Ghi/lấy Gemini vector thật trên PostgreSQL test branch | **NOT TESTED** |
| Gemini API thật, chất lượng tiếng Việt, quyền model và Free Tier | **NOT TESTED**, không gọi API thật |
| Expo Go trên điện thoại | **NOT TESTED** trong lượt này |

Không có test FAIL còn lại. Test kiểm tra JSON/system instruction đúng định dạng Gemini, task type khác nhau giữa document/query, chuẩn hóa, batch/order, lỗi 400/401/403/404/429/500/503 không retry/không lộ secret, phản hồi dở dang/blocked/thought-only, vector sai, AI tắt/thiếu key, status, provenance cùng dimension khác model và không ghi đè vector không rõ nguồn. HTTP thật tới AI bị chặn ở fixture test; Postgres tests chỉ được phép dùng test branch riêng.

## Chạy và thử PDF tiếng Việt sau khi được phép bật AI

1. Điền key trong `.env` backend. Xác minh model và Free Tier, xác nhận cho phép thử; sau đó mới đổi `AI_ENABLED=true` và khởi động lại backend. Nếu chưa xác nhận, giữ false.
2. Chạy backend:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

3. Chạy frontend, dùng `EXPO_PUBLIC_API_URL=http://<IP-LAN>:8000` cho điện thoại cùng mạng, không dùng localhost trên điện thoại:

```powershell
cd D:\DACN2\mobile-rn
npx.cmd expo start --clear
```

4. Dùng Expo Go tương thích SDK dự án. Đăng nhập → tạo/chọn môn học → upload một PDF tiếng Việt ngắn có text chọn được, không phải ảnh scan. Chọn tài liệu không có thông tin nhạy cảm; nội dung chunk được gửi đến Google khi dùng AI.
5. Trong chi tiết PDF bấm chuẩn bị/lập chỉ mục AI. Mỗi yêu cầu xử lý tối đa một batch; xem embedded_chunk_count và tiếp tục thủ công nếu chưa đủ. Không bấm lặp khi yêu cầu chưa xác nhận, không tự tăng quota.
6. Hỏi một câu có đáp án rõ trong PDF, ví dụ “Tài liệu định nghĩa [khái niệm xuất hiện trong PDF] như thế nào?”. Kiểm tra câu trả lời và nguồn đúng trang bằng cách mở PDF.
7. Hỏi câu ngoài nội dung, ví dụ một chủ đề hoàn toàn không xuất hiện trong PDF. Kỳ vọng thông báo chưa đủ thông tin; không chấp nhận câu trả lời không có bằng chứng.
8. Thử Tóm tắt trên 1–2 trang trước, xem nguồn và tiến độ, rồi mới chọn toàn bộ PDF. Quiz AI chỉ tạo gợi ý để xem/sửa, chưa lưu tự động. Các thao tác này cũng dùng quota Gemini.
9. Nếu 429: dừng và kiểm tra quota; nếu model/key bị từ chối: kiểm tra Google AI Studio, không đổi provider tự động. Khi hoàn tất thử, có thể đưa AI_ENABLED=false và restart backend.

Lưu ý: tính năng tạo embeddings/quiz/chat ghi dữ liệu người dùng bình thường khi chạy app thật. Để kiểm thử ghi có thể lặp và dọn an toàn, dùng branch riêng theo `docs/TEST_DATABASE_SETUP.md`. Không dùng suite test ghi vào database ứng dụng. Chưa thực hiện các bước AI thật hoặc điện thoại trong báo cáo này.
