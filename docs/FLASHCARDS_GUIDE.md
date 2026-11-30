# StudyAI — Flashcard và ôn tập thông minh

## Trạng thái an toàn hiện tại

- SQLAlchemy có một bộ model duy nhất trong `backend/app/models/flashcards.py`; `study.py` chỉ chứa các model nghiệp vụ cũ.
- Migration `20261130_0002` nối tiếp `20261127_0001`. Lượt rà soát hiện tại giữ nguyên cả hai file; audit chỉ đọc gặp lỗi kết nối, nên chưa xác nhận lại revision của database ứng dụng hoặc các database khác. Không chạy migration, downgrade hoặc ghi dữ liệu lên Neon.
- `FLASHCARDS_ENABLED`, `FLASHCARDS_AI_ENABLED` và `AI_ENABLED` mặc định `false`. Khi chưa có migration, các API tính năng trả 503 nhưng authentication, môn học, PDF và RAG hiện có không bị ảnh hưởng.
- Chưa có database/branch test được cấu hình. Các tests PostgreSQL bị skip an toàn; chỉ thực hiện ghi khi target riêng được xác nhận và preflight đạt.

Kết quả và danh sách chỉnh sửa mới nhất: [FLASHCARDS_COMPLETION_REPORT.md](FLASHCARDS_COMPLETION_REPORT.md).

## Thiết kế dữ liệu đề xuất

Migration thêm đúng ba bảng, không sửa các bảng hoặc dữ liệu đang có:

1. `flashcard_decks`: chủ sở hữu, môn học, tài liệu tùy chọn, tên/mô tả và timestamps. Foreign key ghép bảo đảm môn/tài liệu thuộc cùng người dùng.
2. `flashcards`: chủ sở hữu, bộ thẻ, câu hỏi, đáp án, topic tùy chọn, nguồn document/chunk/trang tùy chọn, thời điểm ôn tiếp theo và trạng thái lịch tính theo phút. Version dùng để từ chối thao tác đồng thời trên dữ liệu cũ.
3. `flashcard_reviews`: chủ sở hữu/thẻ, request id duy nhất theo người dùng, rating, snapshot câu hỏi, lịch cũ/mới và thời điểm đánh giá. Dữ liệu lịch sử được giữ khi sửa nội dung; xóa thẻ/bộ thẻ sẽ xóa lịch sử thuộc các thẻ đó.

Các constraint kiểm tra nội dung, rating, trang nguồn và bộ đếm lịch; index phục vụ truy vấn thẻ đến hạn và lịch sử. Không cần pgvector mới hoặc extension mới. Downgrade bị khóa có chủ đích để tránh xóa dữ liệu học tập.

## Quy tắc lập lịch

Rating API/UI thống nhất như sau:

| UI | Giá trị API | Lịch kế tiếp |
|---|---|---|
| Quên | `again` | 10 phút; reset chuỗi nhớ và tăng số lần quên |
| Khó | `hard` | tối thiểu 1 ngày; nhân khoảng cũ với 1,2 |
| Nhớ | `good` | lần đầu 1 ngày; các lần sau tối thiểu 3 ngày, nhân khoảng cũ với 2 |
| Dễ | `easy` | tối thiểu 4 ngày; nhân khoảng cũ với 2,5 |

Mọi khoảng cách được làm tròn lên phút và giới hạn tối đa 365 ngày. Đây là heuristic dễ giải thích, không phải đánh giá năng lực hay mô hình khoa học về trí nhớ. Request review mang `expected_version` và `request_id`; gửi lại cùng request không tạo lượt lặp.

## Điểm yếu từ quiz

`Quiz`, `QuizQuestion`, `QuizResult` đã có model trong schema cũ nhưng hiện chưa có API làm/tạo quiz. Thống kê chỉ đọc kết quả thực được lưu, đối chiếu `answers` theo dạng `{question_uuid: option_index}` với câu hỏi/đáp án hiện có. Tổng đúng/sai dùng `score`/`total`; nhóm chi tiết theo môn, tài liệu và trang đã xác minh.

`QuizQuestion` hiện không có trường topic, nên không tự suy diễn/chế tạo chủ đề. Chỉ đánh dấu nhóm cần ưu tiên ôn khi có ít nhất 5 câu trả lời qua ít nhất 3 lượt làm, và tỷ lệ đúng dưới 60% với tối thiểu 2 câu sai. Đây là tín hiệu ôn tập, không phải kết luận về năng lực. Tối đa 500 lượt gần nhất được phân tích chi tiết; tổng điểm lấy từ toàn bộ kết quả đã lưu. Flashcard gợi ý chỉ lấy thẻ có cùng chủ sở hữu, môn, tài liệu và trang nguồn.

## AI đề xuất từ PDF

AI tắt mặc định. Đề xuất chỉ hoạt động khi bật cả `FLASHCARDS_ENABLED`, `FLASHCARDS_AI_ENABLED`, `AI_ENABLED` và có API key backend. Nút UI chỉ hiển thị khi `/flashcards/status` cho phép. Thao tác gửi tối đa 6 chunks nguồn; kết quả không tự lưu, người dùng xem/sửa trước khi tạo thẻ.

Backend xác thực cấu trúc bằng Pydantic, chỉ chấp nhận chunk ID có trong context đã chọn và lấy tài liệu/trang từ chunk trong database, không tin citation do model tự tạo. Unit/integration tests mock provider và cấm truy cập mạng AI. Không cấu hình key, không gọi dịch vụ thật trong lượt triển khai này.

## Kiểm thử database riêng

Chỉ sau khi duyệt migration và chuẩn bị Neon branch/database test riêng:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py
.\.venv\Scripts\python.exe scripts/upgrade_flashcards_test.py --apply-reviewed-migration
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-flashcards
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -W error
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

Chỉ thực hiện lệnh migration sau khi preflight xác nhận branch TEST và chủ dự án duyệt cấu trúc. Công cụ riêng truyền connection TEST vào Alembic; lệnh Alembic mặc định vẫn có thể dùng DATABASE_URL của ứng dụng nên không dùng để chuyển qua lại môi trường. Không dùng connection string production. Tests integration rollback trong transaction trên database test; chưa có target test hiện tại nên chúng đang `SKIPPED / NOT TESTED`.

## Chạy giao diện trên Expo Go

Sau khi test branch có revision `20261130_0002` và backend test đã khởi động, đặt biến chỉ trong terminal backend:

```powershell
cd D:\DACN2\backend
$env:FLASHCARDS_ENABLED='true'
$env:FLASHCARDS_AI_ENABLED='false'
$env:AI_ENABLED='false'
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000
```

Trong terminal Expo, dùng IP Wi-Fi của máy tính, không dùng `localhost` trên điện thoại:

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://<IP_WIFI_CUA_MAY>:18000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:18000'
npx.cmd expo start --clear
```

Mở tab **Ôn tập** → tạo bộ thẻ → mở bộ → thêm/sửa thẻ → chạm thẻ để lật → chọn Quên/Khó/Nhớ/Dễ. Các màn lịch sử và điểm cần ôn lấy dữ liệu API. Chỉ thử thao tác ghi trên TEST database; thiết bị Expo Go thật chưa được xác minh trong lượt này.
