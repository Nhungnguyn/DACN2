# StudyAI — kiểm tra Chat AI/RAG ngày 02/12/2026

## Kết luận

**Chưa sử dụng được Chat AI với PDF thật theo cấu hình hiện tại.** Có ba trở ngại được xác minh: AI đang tắt trong cấu hình backend; PDF hiện có chưa có embedding; URL API native lưu trong frontend dùng IP cũ. Chưa phát hiện test tự động nào FAIL trong nhóm đã chạy, nhưng mock PASS không chứng minh Gemini/pgvector end-to-end hoạt động với tài liệu thật.

Lượt này chỉ đọc source/cấu hình và audit PostgreSQL bằng transaction READ ONLY; chạy test trong bộ fixture riêng. Không sửa `.env`, source hoặc database production; không bật AI lâu dài, gọi Gemini, migration, commit/push. File báo cáo này là artifact chẩn đoán mới.

## Bằng chứng hiện trạng

| Kiểm tra | Kết quả thực tế | Đánh giá |
|---|---|---|
| Cấu hình backend đọc mới | provider gemini; enabled=false; configured=true | Chặn AI có chủ đích. configured chỉ chứng minh có key cấu hình, không xác minh key còn hợp lệ/quota. |
| Model cấu hình | chat gemini-3.5-flash-lite; embedding gemini-embedding-001; 768 chiều | Chưa gọi model thật trong lượt này. |
| Gate provider | require_ai_enabled bị chặn với status 503 | PASS: không gọi AI khi tắt. |
| Backend đang chạy | /health=200; /health/db=200; bind 0.0.0.0:8000 | PASS từ PC, không phải truy cập từ điện thoại. |
| Endpoint status đang chạy | GET /chat/status không JWT trả 401 | PASS bảo vệ JWT. Chưa đăng nhập production để đọc trạng thái process qua API. |
| Status qua TestClient mới | Với identity fixture: HTTP 200, enabled=false; không identity:401 | PASS theo cấu hình backend hiện đọc; không tạo user/token production. |
| Database ứng dụng | Revision 20261127_0001; pgvector 0.8.7; embedding column vector | RAG dùng schema hiện có, không cần migration mới chỉ để lưu 768 chiều. |
| PDF | 1 document status ready; 20 chunks; 20 chunks có page bounds hợp lệ | PASS trạng thái trích xuất theo metadata; chưa chấm chất lượng text/PDF tiếng Việt. |
| File PDF | 1 tồn tại, 0 thiếu, 0 đường dẫn không an toàn trong lần kiểm tra | PASS kiểm tra tồn tại; không mở nội dung riêng tư ra báo cáo. |
| Embedding đã lưu | **0/20 chunks** có vector; danh sách dimension lưu rỗng | **FAIL điều kiện sẵn sàng hỏi đáp**: chưa lập chỉ mục. Không phải lỗi pgvector đã được chứng minh. |
| SQL vector probe chỉ đọc | Cast vector 768 chiều, norm gần 1, cosine distance với chính nó gần 0 | PASS phép toán pgvector; vector probe là dữ liệu số tổng hợp trong SELECT, không lưu bảng, không tạo bằng Gemini. |
| Lịch sử ứng dụng | 0 conversations, 0 messages tại lúc audit | Chưa có bằng chứng một phiên RAG production đã được lưu. |
| URL API native trong .env | http://192.168.1.17:8000; IPv4 Wi-Fi PC hiện 192.168.1.4 | **FAIL cấu hình mạng hiện tại**; chưa sửa file. |
| URL Web trong .env | http://localhost:8000 | Phù hợp trình duyệt trên PC; native không dùng biến WEB. |

Không suy ra model gốc của embedding chỉ từ dimension; service hiện có manifest provenance private, kiểm tra provider/model/dimension và fingerprint trước truy xuất hoặc bổ sung embedding. Vì chưa có vector lưu, chưa thể chứng minh provenance/truy xuất trên dữ liệu ứng dụng thật bằng audit này.

## Luồng frontend và API

Đã đọc `mobile-rn/src/features/chat/ChatScreen.tsx`, `src/services/chat.ts`, `src/services/library.ts`, `src/services/api.ts` và các phần backend tương ứng.

- UI chọn môn hoặc PDF, hiện tên nguồn, lịch sử hội thoại, loading/error/empty; không PDF thì hướng dẫn tải lên.
- AI chưa enabled/configured: hiện “AI chưa sẵn sàng”, có Kiểm tra lại; ô nhập/nút gửi và chuẩn bị embedding bị chặn theo điều kiện.
- PDF ready chưa đồng nghĩa AI ready: UI so sánh chunk_count với embedded_chunk_count, cần đủ embedding trước hỏi mới.
- “Chuẩn bị PDF cho AI” gọi index một batch mỗi tài liệu; nếu còn chunk thiếu phải bấm chuẩn bị tiếp. Chọn cả môn có thể gọi cho nhiều PDF, cần tính ngân sách trước khi bật AI thật.
- `chatApi.ask` POST `/chat/ask` với question và đúng một scope document_id/subject_id/conversation_id, Bearer JWT, timeout 90 giây. Backend nhận cùng contract. Frontend lấy lịch sử sau khi gửi để hiển thị phản hồi đã lưu.
- Citation hiển thị tên tài liệu và trang hoặc khoảng trang từ `message.sources`; bấm mở màn hình chi tiết tài liệu. Hiện route chỉ truyền document ID, **không tự nhảy PDF đến trang citation**.
- API routes khớp frontend, nhưng base URL native đang dùng IP cũ. Chưa thử request đăng nhập/hỏi thật từ điện thoại trong lượt này.

| API FastAPI | Chức năng |
|---|---|
| GET /chat/status | Trạng thái enabled/configured/model, yêu cầu JWT. |
| POST /documents/{document_id}/index | Chủ sở hữu lập chỉ mục phần chunk thiếu; thao tác này gọi AI và ghi vector khi được bật, không gọi trong lượt audit. |
| POST /chat/ask | Hỏi trong scope được phép; query embedding → pgvector retrieval → trả lời có nguồn → lưu turn. Không gọi trên production trong lượt audit. |
| GET /chat/conversations | Lịch sử thuộc tài khoản. |
| GET /chat/conversations/{id} | Tin nhắn và nguồn đã lưu, kiểm tra chủ sở hữu. |

Backend kiểm tra ready/chunks/embedding đầy đủ, dimension và model identity. Query pgvector lọc user ở cả document và chunk, scope môn/PDF, khoảng cách cosine, top-k và ngân sách context. Gemini document embedding dùng RETRIEVAL_DOCUMENT, câu hỏi dùng RETRIEVAL_QUERY. JSON câu trả lời được kiểm tra, citation chỉ nhận chunk ID từ context truy xuất; nguồn giả hoặc không có citation chuyển sang câu trả lời thiếu căn cứ. Số trang/tên tài liệu lấy lại từ chunk đã truy xuất, không tin số trang do model tự đưa ra.

Lưu ý: endpoint có thể trả 409 vì chưa đủ embedding **trước khi** tới gate provider. Khi tới provider trong trạng thái AI tắt, gate trả 503; không nên kỳ vọng mọi request hỏi khi AI tắt đều trả đúng một mã lỗi.

## Kiểm thử đã chạy

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m pytest -q tests/test_rag_services.py tests/test_rag_safety.py tests/test_gemini_provider.py tests/test_neon_rag.py tests/test_local_end_to_end.py
```

**62 PASS, 3 SKIPPED, 0 FAIL — 8,95 giây.**

- RAG/services/safety: scope, JWT, SQL owner filtering, giới hạn context, dữ liệu PDF không đáng tin, bỏ citation giả, thiếu căn cứ, lịch sử, vector không hợp lệ/dimension khác, batch/idempotency/rollback khi lỗi.
- Gemini adapter tests dùng mock SDK/transport, kiểm tra model/task type/dimension/JSON/lỗi provider; không gửi request đến Google.
- Local end-to-end: FastAPI/JWT/Argon2/SQL/file thật trên SQLite riêng, AI và phép đo khoảng cách retrieval được mock; có source/page trong response. Không phải bài pgvector PostgreSQL thật.
- 3 bài test_neon_rag SKIPPED vì chưa opt-in PostgreSQL test; kiểm tra cấu hình hiện tại thấy TEST_DATABASE_URL chưa có và TEST_DATABASE_CONFIRMED=false. Không dùng production thay môi trường test.
- Fixture conftest chặn mạng provider thật; việc monkeypatch AI trong process test không đổi cấu hình backend ứng dụng.

```powershell
cd D:\DACN2\mobile-rn
npm.cmd run test:api
npm.cmd run test:ui
npm.cmd run typecheck
npm.cmd run lint
```

**10 PASS frontend**, TypeScript PASS, lint PASS. Các test này xác minh transport/PDF/JWT và trạng thái hiển thị nguồn sẵn sàng/AI tắt, không phải render tương tác toàn bộ ChatScreen trên thiết bị. Chưa chạy lại browser UI trong lượt này.

**NOT TESTED:** Gemini thật hỏi PDF tiếng Việt, query embedding thật, retrieval dựa trên vector Gemini đã lưu, chất lượng câu trả lời/citation thực, hiển thị và thao tác citation trên Expo Go. Smoke Gemini ở lượt trước chỉ chứng minh kết nối API tại thời điểm đó, không thay thế các bài này.

## Cần làm trước khi hỏi đáp PDF thật

1. Đặt API native đúng IPv4 hiện tại; có thể thử bằng biến terminal `EXPO_PUBLIC_API_URL=http://192.168.1.4:8000`, restart Metro/reload Expo Go. Không dùng localhost/0.0.0.0 cho API trên điện thoại. Máy tính/điện thoại cùng Wi-Fi; kiểm tra /health từ trình duyệt điện thoại. Lượt này không sửa .env.
2. Chuẩn bị branch PostgreSQL TEST độc lập trong backend/.env.test, xác nhận target; chạy 3 integration test pgvector trên TEST với mock AI. Xem docs/TEST_DATABASE_SETUP.md; không migration/reset production. RAG schema 0001 hiện đáp ứng vector 768, không cần bật migration Flashcard/planner để hỏi PDF.
3. Thống nhất phạm vi và số lần gọi Gemini mới trước bật AI: indexing gửi text PDF đến Google và mỗi câu hỏi thường cần embedding query cùng chat; không giới hạn cả pipeline vào một chat smoke. Không tự dùng lại quyền hai lời gọi smoke đã tiêu thụ.
4. Sau khi được chấp thuận, chỉ bật AI trong process backend TEST, giữ provider/model thống nhất; upload/chọn một PDF tiếng Việt ngắn có lớp text trong môi trường TEST, lập chỉ mục đủ các chunk rồi xác minh vector 768 cùng provenance. Không sửa production khi chưa được duyệt riêng.
5. Hỏi câu có đáp án rõ trong PDF, đối chiếu câu trả lời/tài liệu/trang; kiểm tra ngoài phạm vi theo ngân sách cho phép, quota/timeout, lịch sử và phân quyền tài khoản B. Chỉ ghi Gemini/PDF PASS sau khi đã chạy thật.

Không có lý do sửa framework, schema hoặc bật AI trong lượt chẩn đoán này. Trở ngại hiện tại là cấu hình bật dịch vụ có chủ đích, dữ liệu chưa lập chỉ mục, URL frontend lỗi thời và thiếu môi trường test PostgreSQL; phần chất lượng AI và thiết bị vẫn cần bằng chứng thực tế.
