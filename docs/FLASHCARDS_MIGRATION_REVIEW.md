# Đề xuất duyệt migration Flashcard

**Chưa thực thi.** Theo yêu cầu của chủ dự án, không tự áp dụng migration lên Neon production. File đề xuất: `backend/migrations/versions/20261130_0002_flashcards.py`, down_revision=`20261127_0001`.

## Cấu trúc

- `flashcard_decks`: UUID PK; user_id; subject_id bắt buộc; document_id tùy chọn; name 120 ký tự; description; created_at/updated_at. Unique `(id,user_id)`, FK owner tới subject và document. Index `(user_id,subject_id)`.
- `flashcards`: UUID PK; user_id/deck_id; question tối đa 2.000, answer tối đa 6.000; topic tùy chọn 120 ký tự; source_document_id/source_chunk_id/source_page tùy chọn; due_at UTC; interval_minutes/repetitions/lapses/version không âm; timestamps. Unique `(id,user_id)`, FK composite tới deck/source owner; chunk FK RESTRICT. Index `(user_id,due_at)` và deck_id.
- `flashcard_reviews`: UUID PK; user_id/card_id; request_id tối đa 80; rating; card_version; question_snapshot; previous_due_at/next_due_at; interval trước/sau; reviewed_at UTC. Unique `(user_id,request_id)` để retry, FK composite tới thẻ. Index `(user_id,reviewed_at)` và card_id.

## Tác động

1. Tăng từ 10 lên 13 bảng nghiệp vụ; không sửa/đổi tên/xóa cột bảng cũ, không backfill hoặc thay vector dimension.
2. Chỉ tạo mới bảng/index và các FK. DDL vẫn có thể lấy lock tham chiếu trên bảng cũ trong lúc chạy; cần thời điểm phù hợp khi triển khai production sau này.
3. RESTRICT bảo vệ nguồn: không xóa môn/PDF/chunk đang có bộ/thẻ tham chiếu. API xóa dữ liệu liên quan có thể trả 409 thay vì xóa nguồn của thẻ.
4. Xóa thẻ cascade lịch sử của thẻ; xóa bộ cascade thẻ/lịch sử trong bộ. Không cascade ngược về PDF/môn.
5. `FLASHCARDS_ENABLED=false` mặc định nên code có thể tồn tại trước migration. Code không tự create_all, upgrade, reset hoặc downgrade lúc khởi động.
6. Downgrade mới bị chặn bằng RuntimeError để tránh mất dữ liệu; rollback ứng dụng bằng cách tắt cờ Flashcard, giữ nguyên bảng mới. Không dùng downgrade để quay lại.

## Quy trình sau khi chủ dự án duyệt

1. Xác nhận riêng việc áp dụng **trên branch test**, chưa phải production. Chuẩn bị [database test](TEST_DATABASE_SETUP.md) và điền `backend/.env.test`, không gửi connection string trong chat.
2. Kiểm tra target/schema cũ bằng preflight. Nếu không đúng revision 20261127_0001 hoặc schema đã biết, không tự stamp/reset/sửa dữ liệu để vượt kiểm tra.
3. Chỉ sau khi đã đọc và duyệt migration, có thể chạy công cụ riêng cho TEST:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py
.\.venv\Scripts\python.exe scripts/upgrade_flashcards_test.py --apply-reviewed-migration
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-flashcards
```

Công cụ migration chỉ dùng TEST_DATABASE_URL đã xác nhận và khác database ứng dụng; không dùng DATABASE_URL fallback. Connection được truyền trực tiếp vào Alembic theo [cơ chế chính thức](https://alembic.sqlalchemy.org/en/latest/cookbook.html#sharing-a-connection-across-one-or-more-programmatic-migration-commands). Không sửa `.env` để đổi qua lại production/test. Công cụ chưa được chạy áp dụng thật trong đợt này; hiện chỉ kiểm tra an toàn từ chối target không hợp lệ.

4. Chạy tests:

```powershell
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -rs -W error
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

5. Khi test và Expo Go đạt, lập quyết định triển khai production riêng: kiểm tra bản sao lưu/khả năng phục hồi, thời điểm triển khai, rồi mới thực hiện thao tác được duyệt. **Không chạy `alembic upgrade head` theo thói quen trên backend đang trỏ production khi migration này chưa được duyệt.**

Quyết định cần duyệt hiện tại: cấu trúc 3 bảng, các ràng buộc nguồn RESTRICT, hành vi cascade khi người dùng chủ động xóa thẻ/bộ, và cho phép áp dụng revision `20261130_0002` lên branch test riêng trước. Việc bật AI đề xuất cần chấp thuận riêng, không đi kèm phê duyệt schema.
