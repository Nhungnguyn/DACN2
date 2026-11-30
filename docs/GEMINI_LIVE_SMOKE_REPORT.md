# Kiểm thử Gemini thật — 30/11/2026

Đã thực hiện sau khi chủ dự án xác nhận Free Tier và cho phép tối đa một yêu cầu chat cùng một yêu cầu embedding. Không tự xác minh billing bằng API.

| Kiểm tra | Kết quả thực tế |
|---|---|
| Backend nhận diện key | CÓ; không xuất giá trị key |
| Frontend không còn mục GEMINI_API_KEY | PASS |
| Hai file .env được Git bỏ qua, không tracked | PASS |
| Khóa trong nội dung các commit hiện có tại máy và source frontend | Không tìm thấy; không xác minh được mọi bản sao/remote công khai |
| Chat | PASS, HTTP 200; JSON đúng `{ "ok": true }` |
| Model chat yêu cầu | gemini-3.5-flash-lite |
| Model version Google trả về | gemini-3.5-flash-lite |
| Embedding | PASS, HTTP 200; một vector hữu hạn, 768 chiều, chuẩn hóa L2 với norm gần 1 |
| Model embedding yêu cầu | gemini-embedding-001; RETRIEVAL_DOCUMENT |
| Số HTTP request thực tế tới Gemini | Chính xác 2: một generateContent và một batchEmbedContents chứa một đầu vào ngắn |
| Retry, fallback hoặc gọi models.list | Không |
| Lỗi key/quota/model trong hai yêu cầu | Không |

AI_ENABLED=true chỉ trong process kiểm thử. Process đã kết thúc; backend/.env vẫn giữ AI_ENABLED=false và GEMINI_CHAT_MODEL=gemini-2.5-flash. Không thay đổi cấu hình lâu dài. Không upload PDF, không kết nối hoặc ghi Neon, không migration, không commit/push. Log SDK/HTTP đã tắt trong process; báo cáo không chứa key, raw response hoặc vector.

Kết nối Gemini chat và embedding thật đã được xác minh. Đủ điều kiện bắt đầu kiểm thử tích hợp RAG với PDF trong môi trường test; chưa chứng minh chất lượng trả lời, nguồn trang, truy xuất pgvector end-to-end hay hoạt động Expo Go bằng PDF thật.

Bước tiếp theo: chọn gemini-3.5-flash-lite cho cấu hình thử ứng dụng, bật AI có kiểm soát trong môi trường test, dùng PDF tiếng Việt ngắn có text, lập chỉ mục, hỏi một câu có trong tài liệu và một câu ngoài tài liệu, đối chiếu nguồn trang. Việc này phát sinh thêm lời gọi AI và dữ liệu thử, cần phạm vi cho phép mới; không thực hiện trong giới hạn smoke test hai lượt này.
