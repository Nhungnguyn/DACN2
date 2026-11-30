# Duyệt migration lộ trình học tập

**Đề xuất mới: `20261130_0003_study_plans.py`. Chưa chạy migration trong lượt triển khai này.** Audit chỉ đọc database ứng dụng gặp OperationalError; không coi trạng thái áp dụng ở bất cứ target chưa kiểm tra nào là đã biết.

## Dependency và schema

Chuỗi bắt buộc: `20261127_0001` (10 bảng) → `20261130_0002` (Flashcard, 13 bảng) → `20261130_0003` (lộ trình, 16 bảng). Hai file cũ không thay đổi.

- `study_plans`: UUID PK, user_id, subject_id, title, exam_date, timezone, daily_minutes 1–480, document_ids JSONB array được API kiểm tra ownership, version/generation, timestamps. Unique `(id,user_id)` và FK subject owner.
- `study_tasks`: UUID PK, user_id/plan_id, generation/resource_key unique trong generation, title/activity, duration 1–25 phút, scheduled_for nullable, status bốn mức, actual_minutes nullable tự khai, document/Quiz/question/Flashcard nguồn, trang, priority/reason, version và is_active. Nguồn thực được tạo từ dữ liệu thuộc owner; FK composite kiểm tra owner ở plan/document/Quiz/Flashcard.
- `study_sessions`: lịch sử của task, request_id unique theo user, task_version, trạng thái/ngày trước-sau, reported_minutes nullable, lý do, created_at. Một bảng lưu cả sự kiện tiến độ và điều chỉnh lịch, không thêm bảng lịch sử dư thừa hoặc tạo thời gian timer giả.

Thêm ba bảng và bốn index thường; không ALTER/DROP bảng cũ, không thêm vector dimension hoặc gọi AI. SQL DDL trong revision được cố định, không import model ứng dụng khi chạy. Downgrade từ chối thao tác phá dữ liệu; rollback ứng dụng bằng cách tắt feature và giữ bảng/lịch sử.

## Tác động cần chấp thuận

1. FK tạo tham chiếu có thể lấy lock lúc DDL; cân nhắc thời điểm áp dụng sau khi thử riêng trên TEST.
2. Nguồn PDF/Quiz/câu hỏi/Flashcard có task tham chiếu sẽ bị RESTRICT khi xóa. Task archive vẫn giữ nguồn để bảo toàn lịch sử. Cần xử lý/xóa kế hoạch liên quan trước nếu muốn xóa nguồn; không tự tháo tham chiếu hoặc xóa nguồn.
3. Người dùng chủ động xóa kế hoạch sẽ cascade toàn bộ task/session của chính kế hoạch sau xác nhận UI; nguồn môn/PDF/Quiz/Flashcard không bị xóa ngược.
4. Sửa kế hoạch archive nhiệm vụ chưa xong, giữ các việc completed và lịch sử. Có thể tăng số hàng theo các lần sửa; cần chính sách lưu trữ sau này nếu dữ liệu lớn.
5. Feature mặc định false; không tự áp dụng schema lúc startup. Phê duyệt migration không bật AI hoặc dịch vụ trả phí.

## Thao tác sau khi được duyệt, chỉ trên TEST trước

1. Chuẩn bị branch/database TEST và điền `backend/.env.test` theo [hướng dẫn](TEST_DATABASE_SETUP.md). Không gửi connection string qua chat.
2. Chạy preflight. Nếu còn ở 0001, dừng để xác nhận/duyệt Flashcard riêng; không để một lệnh `upgrade head` tự áp dụng migration đang chờ duyệt.
3. Chỉ sau khi **Flashcard đã được duyệt và target TEST đã có 0002**, và **migration lộ trình đã được duyệt**, thực hiện:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-flashcards
.\.venv\Scripts\python.exe scripts/upgrade_study_plans_test.py --apply-reviewed-migration
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-study-plans
```

Công cụ chỉ dùng TEST_DATABASE_URL đã xác nhận, từ chối cùng database ứng dụng kể cả pooled/direct hoặc đổi role; truyền connection TEST vào Alembic, không dùng DATABASE_URL fallback. Không có cờ áp dụng thì không kết nối/upgrade; target 0001 bị từ chối thay vì ngầm áp dụng Flashcard. Target đã ở 0003 thì không sửa gì.

4. Chạy tests với AI tắt:

```powershell
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -rs -W error
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

5. Chạy server TEST/Expo theo [báo cáo](STUDY_PLANS_REPORT.md). Khi integration/thiết bị đạt, lập bước triển khai production riêng và chỉ thực hiện sau phê duyệt target/khả năng phục hồi/thời điểm triển khai. Không reset, downgrade hoặc stamp để vượt lỗi schema.

Trong lượt hiện tại chỉ xác minh SQL offline và safety guard từ chối target sai; **chưa áp dụng schema online hoặc mua/kích hoạt dịch vụ nào**.
