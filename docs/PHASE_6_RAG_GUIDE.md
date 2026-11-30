# StudyAI — Giai đoạn 6: RAG

## Hiện trạng triển khai

Backend hiện có các dịch vụ tách biệt cho trích xuất PDF (`pdf_processing.py`), làm sạch/chia chunks (`text_chunking.py`), gọi provider (`ai_provider.py`), embedding, truy xuất pgvector, điều phối chat và lịch sử hội thoại. Ứng dụng không gọi AI trong lúc upload. Người dùng phải chủ động lập chỉ mục tài liệu trước khi hỏi.

Không thay đổi model SQLAlchemy hiện có, migration `20261127_0001` hay Neon schema. `document_chunks.embedding` tiếp tục là kiểu vector không chỉ định dimension; giá trị mặc định trong cấu hình ứng dụng là 1536 và được kiểm tra trước khi lưu/truy vấn. Chưa tạo vector index vì production schema thay đổi cần migration được xem xét riêng.

## Mô hình đề xuất

- Embedding: `text-embedding-3-small`, **1536 dimensions**; multilingual và phù hợp để thử nghiệm câu hỏi/tài liệu tiếng Việt với chi phí thấp hơn các model lớn. Thay đổi model hoặc dimension cần lập chỉ mục lại tất cả chunks; schema hiện tại chưa lưu định danh model trên mỗi chunk.
- Chat: `gpt-4o-mini` để bắt đầu với chi phí suy luận thấp. Chất lượng tiếng Việt và chi phí cần được đo bằng bộ câu hỏi đồ án trước khi chốt triển khai.
- Provider mặc định dùng API tương thích OpenAI. Không có API key trong môi trường hiện tại; chưa gửi request ra ngoài và chưa xác nhận model/giá thực tế. Có thể đổi endpoint/model sau khi xác nhận nhà cung cấp. API key chỉ đặt ở backend.

## Cấu hình AI thật (chưa thực hiện)

1. Tạo/nhận API key từ nhà cung cấp sau khi chủ dự án quyết định chi phí và điều khoản.
2. Thêm vào `backend/.env`: `AI_API_KEY`, `AI_API_BASE_URL`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_DIMENSIONS`, `AI_CHAT_MODEL`.
3. Khởi động lại backend. `/health` không xác nhận API AI; kiểm tra key bằng thao tác có chủ đích sau khi xác nhận đã bật thanh toán/giới hạn ngân sách ở nhà cung cấp.
4. Vào chi tiết tài liệu và nhấn **Chuẩn bị tài liệu cho AI**. Mỗi chunk thiếu embedding được gửi theo batch; embedding đã tồn tại không được tạo lại.
5. Mở tab **AI Chat**, chọn môn học hoặc tài liệu và gửi câu hỏi.

Không thêm key vào `mobile-rn/.env`, source code, log hoặc Git. Không chạy AI thật tự động trong tests.

## API

- `POST /documents/{document_id}/index`: index các chunks còn thiếu embedding; lặp lại không gọi provider nếu tất cả chunks đã có vector.
- `POST /documents/{document_id}/process`: xử lý PDF chưa có chunks; yêu cầu này giữ nguyên chunks nếu tài liệu đã xử lý.
- `GET /chat/status`: trạng thái AI, model và dimension hiện cấu hình; không trả API key.
- `POST /chat/ask`: body gồm `question` và đúng một scope `subject_id`/`document_id`, hoặc `conversation_id` để tiếp tục.
- `GET /chat/conversations`: liệt kê hội thoại thuộc tài khoản hiện tại.
- `GET /chat/conversations/{conversation_id}`: đọc tin nhắn và citations.

Hội thoại theo môn học dùng một PDF cùng môn làm anchor theo schema hiện có; scope môn học được giữ trong system message nội bộ. Không thay schema để thêm scope. Hệ thống lọc account ở mọi query và không trả system metadata cho client.

## Hành vi an toàn và giới hạn

- Chỉ truy xuất chunks của document/subject đã chọn, `user_id` lấy từ access token, và tài liệu ở trạng thái `ready`.
- Chat chỉ gọi model khi có nguồn truy xuất. Nếu không tìm thấy chunks, backend trả thông báo “chưa tìm thấy” và không gọi chat model.
- Prompt đánh dấu PDF là dữ liệu không đáng tin cậy, giới hạn context và yêu cầu JSON citations. Citation trả về chỉ giữ lại chunk IDs thực sự truy xuất được.
- Lịch sử lưu trong `conversations`/`messages`, citation IDs ở `messages.cited_chunk_ids`. Không thêm bảng/cột.
- PDF scan không được OCR; nếu không có text, không thể lập chỉ mục hoặc hỏi đáp.
- Ngưỡng cosine distance mặc định là `0.7` nhưng chưa hiệu chỉnh trên dữ liệu thật; đây chỉ là baseline, không phải bảo đảm độ liên quan. Cần đo precision/recall trên bộ câu hỏi có đáp án trước khi dùng cho kết luận quan trọng.
- Vector index không có; tìm kiếm exact cosine có thể chậm khi dữ liệu lớn.
- Filesystem PDF hiện chỉ phù hợp phát triển một máy; AI RAG chưa giải quyết backup/object storage.

## Kiểm thử

Unit tests mock provider và không tạo network requests. Integration tests với Neon ghi dữ liệu phải dùng riêng database/branch test đã xác nhận bằng `scripts/check_test_database.py`. Hiện chưa có `backend/.env.test` xác nhận, do đó tuyệt đối không bật `STUDYAI_RUN_NEON_AUTH=1` trên cấu hình production.

Chạy kiểm thử không ghi production:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m pytest -q -W error
```

End-to-end với provider thật cần API key, chấp thuận chi phí của chủ dự án, database test riêng, và kiểm tra trên thiết bị thật; trạng thái hiện tại là **NOT TESTED**.
