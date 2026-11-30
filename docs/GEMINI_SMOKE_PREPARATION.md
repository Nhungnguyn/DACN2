# Chuẩn bị kiểm thử Gemini thật — 30/11/2026

## Trạng thái đã kiểm tra

- `backend/.env` có mục GEMINI_API_KEY nhưng đang trống khi kiểm tra. Chỉ xuất boolean, không hiển thị hoặc sao chép giá trị key.
- `.env` được `.gitignore` loại trừ và không được Git theo dõi.
- Provider đang chọn: gemini. AI_ENABLED=false.
- Model cấu hình đang giữ: gemini-2.5-flash. Model ưu tiên để thử sau xác nhận: gemini-3.5-flash-lite. Chưa tự đổi cấu hình backend vì chưa xác minh quyền model trên project.
- Embedding: gemini-embedding-001, 768 chiều; giữ nguyên.
- Không gọi models.list/get hoặc generate/embed thật trong giai đoạn chuẩn bị. Free Tier và quyền model theo project: NOT TESTED.
- Không kết nối, upload PDF, ghi dữ liệu hoặc chạy migration Neon trong lượt chuẩn bị này. Không commit/push.

## Tương thích model

Google công bố [3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite#pricing) hỗ trợ đầu vào/đầu ra miễn phí trong Free Tier. Điều này không xác minh tier hay quota của project cụ thể.

Theo [hướng dẫn chuyển model](https://aistudio.google.com/docs/whats-new-gemini-3.6), cần bỏ temperature/top_p/top_k, candidate_count, thinking_budget và không kết thúc request bằng model prefill. Adapter hiện không gửi các tham số đó; đã bổ sung guard chặn prefill trước khi gọi SDK. Vẫn dùng JSON MIME, system instruction, max_output_tokens; mặc định thinking của model mới được giữ nguyên, không gửi tham số reasoning OpenAI. Không có tools hoặc fallback provider/model.

Đã bổ sung test SDK qua MockTransport cho cả 2.5 Flash và 3.5 Flash-Lite, giới hạn đầu ra và guard prefill. Mock kiểm tra payload SDK, không chứng minh server hoặc tài khoản chấp nhận model.

## Xác nhận trong Google AI Studio

1. Mở [API keys](https://aistudio.google.com/api-keys); xác định project gắn với đúng key sẽ dùng, không chia sẻ key trong chat.
2. Mở [Projects](https://aistudio.google.com/projects), chọn đúng project; kiểm tra **Billing Tier** là Free/Free Tier. Nút Set up billing có thể xuất hiện khi chưa gắn billing. Nếu hiện Tier 1/2/3 hoặc Paid, chưa xác nhận Free Tier.
3. Mở [Rate limits](https://aistudio.google.com/rate-limit) cho cùng project. Kiểm tra gemini-3.5-flash-lite và gemini-embedding-001 có quyền/quota khả dụng. Không cần gửi prompt trong AI Studio để làm bước này. Model xuất hiện trong giao diện chưa bảo đảm API call thành công.
4. Đối chiếu [hướng dẫn billing chính thức](https://ai.google.dev/gemini-api/docs/billing#verify-billing). Không bật billing/nâng tier để vượt quota trong lượt thử.
5. Điền GEMINI_API_KEY trực tiếp vào backend/.env trên máy. Giữ AI_ENABLED=false lúc chuẩn bị. Xác nhận bằng chat rằng đúng project đang Free Tier, hai model có quota/quyền, và đồng ý tối đa một lời gọi chat ngắn cùng một lời gọi embedding. Không gửi key.

Nếu không thấy model hoặc không rõ tier, báo lại trạng thái hiển thị (không có secret); không tự đổi sang model trả phí.

## Công cụ đã chuẩn bị

File mới `backend/scripts/smoke_gemini.py` mặc định **chỉ kiểm tra cấu hình**, không tạo SDK client:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/smoke_gemini.py
```

Chế độ live bị chặn nếu thiếu xác nhận, key, AI_ENABLED=true hoặc cấu hình embedding đúng. Sau xác nhận, chạy trong một process riêng để không mở AI cho toàn bộ ứng dụng đang phục vụ:

```powershell
# Chỉ thực hiện sau khi chủ dự án xác nhận Free Tier và cho phép gọi thật.
# Chỉ process con bật AI; .env và backend đang phục vụ vẫn giữ false.
cd D:\DACN2\backend
@'
import os, subprocess, sys
environment = os.environ.copy()
environment['AI_ENABLED'] = 'true'
raise SystemExit(subprocess.call([
    sys.executable, 'scripts/smoke_gemini.py',
    '--allow-live', '--confirm-free-tier'
], env=environment))
'@ | .\.venv\Scripts\python.exe -
```

Script thử chat gemini-3.5-flash-lite với prompt “Chỉ trả JSON {ok:true}” (JSON thực có dấu ngoặc kép), đầu ra tối đa 128 token; sau đó một embedding của câu kiểm tra ngắn, dimension 768 và norm gần 1. Không gửi PDF, dữ liệu cá nhân, secret trong prompt; key chỉ dùng xác thực SDK. Không mở connection database, không lưu vector, không sửa .env. Model chỉ đổi trong process thử rồi được phục hồi.

Tối đa **hai** lời gọi HTTP sinh nội dung/embedding, không có lời gọi liệt kê model phụ. SDK attempts=1, không tự retry hoặc fallback. Nếu chat lỗi (kể cả 429), dừng và bỏ qua embedding. Nếu embedding lỗi, không thử lại. JSON báo model yêu cầu, PASS/FAIL/NOT TESTED, số lượt đã thử và lỗi đã làm sạch; không in raw provider response, key hoặc vector.

Các cờ CLI là khóa chặn thao tác nhầm, không tự xác minh Free Tier qua API. Chỉ chạy khi có xác nhận thật của người dùng. Chưa chạy lệnh live trong lượt chuẩn bị.

## File đã thay đổi trong lượt này

- `backend/app/services/gemini_provider.py`: output cap tùy chọn cho smoke (mặc định ứng dụng giữ 8192), guard prefill.
- `backend/tests/test_gemini_provider.py`: thử hai model và tham số tương thích.
- `backend/tests/test_gemini_smoke.py`: kiểm tra không gọi khi thiếu xác nhận, tối đa hai lượt, dừng khi quota/lỗi, không lộ dữ liệu.
- `backend/scripts/smoke_gemini.py`: công cụ kiểm tra cấu hình mặc định và live có điều kiện.
- Báo cáo này; không thay model hoặc key trong .env.

Kiểm thử tập trung Gemini/RAG: **68 PASS** (mock, không network AI thật). Toàn bộ backend `pytest -q -rs -Werror`: **169 PASS, 23 SKIPPED** trong 40,45 giây; các bài bỏ qua cần TEST_DATABASE_URL riêng. Kiểm thử live: **NOT TESTED**. Expo Go và demo PDF: **NOT TESTED** trong lượt này.

## Sau smoke test

Chỉ khi chat và embedding thật đều PASS mới kết luận kết nối hai dịch vụ thành công. Điều đó vẫn chưa xác minh RAG với PDF. Bước tiếp theo là cho phép rõ phạm vi dữ liệu thử, ưu tiên branch test riêng, mở backend + Expo Go, dùng PDF tiếng Việt ngắn có text, lập chỉ mục theo batch và kiểm tra câu trả lời/trang nguồn cùng một câu ngoài tài liệu. Không thực hiện bước upload/ghi Neon production trong lượt chuẩn bị này.
