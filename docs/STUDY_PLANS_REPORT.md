# StudyAI — lộ trình học tập cá nhân hóa

Ngày 30/11/2026. **Mức hoàn thành: PARTIAL.** Backend, giao diện và kiểm thử cục bộ đã triển khai. Migration chỉ được chuẩn bị; chưa áp dụng lên Neon và chưa kiểm chứng trên Expo Go.

## 1. Điều kiện, chức năng đã hoàn thành

Đã đọc models, migrations, API/Auth, môn/PDF, Flashcard, dữ liệu Quiz và các dịch vụ/thành phần giao diện liên quan.

- Flashcard vẫn có một bộ model chuẩn trong `app/models/flashcards.py`; bộ kiểm thử đồng bộ model/schema/migration vẫn đạt. Không sửa thiết kế hoặc hai migration cũ.
- Authentication, môn/PDF và Flashcard được kiểm thử cục bộ. End-to-end trên Neon test vẫn chưa xác minh; không suy diễn từ source rằng các giai đoạn cũ đã PASS thực tế.
- Quiz có các bảng nghiệp vụ nhưng chưa có API tạo/nộp/chấm bài. Lộ trình chỉ dùng Quiz/QuizResult đã lưu, bổ sung màn **xem lại** câu hỏi có thật; không sinh câu hỏi/điểm giả.
- Audit database chỉ đọc thất bại với OperationalError. TEST_DATABASE_URL chưa được cấu hình. Chưa xác nhận revision thực tế của database ứng dụng hoặc các database khác; không áp dụng hay chỉnh sửa migration cũ vì giả định chúng chưa chạy.

Chức năng mới:

- Tạo kế hoạch theo môn, ngày thi, thời lượng mỗi ngày, múi giờ IANA và 1–20 tài liệu thuộc tài khoản/môn.
- Sinh nhiệm vụ theo ngày, xem dashboard hôm nay, lịch tuần/tháng và danh sách nhiệm vụ từng ngày có phân trang.
- Sửa tên/ngày thi/thời lượng/tài liệu, xóa kế hoạch có xác nhận, xếp lại nhiệm vụ bỏ lỡ, làm mới nhiệm vụ theo dữ liệu học mới.
- Bốn trạng thái: **Chưa bắt đầu, Đang thực hiện, Hoàn thành, Bỏ lỡ**. Quá hạn là tín hiệu tính từ ngày dự kiến, không âm thầm ghi trạng thái trong GET.
- Lưu lịch sử chuyển trạng thái, thay đổi lịch và lưu trữ nhiệm vụ cũ. Hoàn thành giữ nguyên khi chỉnh kế hoạch; nhiệm vụ chưa xong được archive, không xóa lịch sử.
- Số phút thực tế là **tổng phút tự khai cho từng nhiệm vụ**, không tự lấy thời lượng ước tính làm thời gian đã học. Không cộng lặp sau retry/chuyển trạng thái; tổng vẫn giữ cả phần đã học ở nhiệm vụ archive.
- Nguồn PDF, Quiz/câu hỏi và Flashcard được mở nhanh từ nhiệm vụ; nguồn trang chỉ hiển thị khi có căn cứ metadata hợp lệ.
- Kiểm tra owner mọi API và FK composite bảo vệ dữ liệu. Version và request_id bảo vệ cập nhật tiến độ lặp/xung đột.
- Bộ lập kế hoạch **không gọi AI/OpenAI**, không gửi dữ liệu ra provider. Không cần key để dùng luồng này; các cờ AI cũ vẫn mặc định tắt.

## 2. Thuật toán rõ ràng và giới hạn thời lượng

```mermaid
flowchart LR
  Input[Môn, PDF, ngày thi, phút/ngày, múi giờ] --> Rules[Quy tắc từ Quiz và Flashcard thật]
  Rules --> Capacity[Ngân sách ngày và phần thời gian còn lại]
  Capacity --> Scheduled[Nhiệm vụ đã xếp lịch]
  Capacity --> Backlog[Chưa xếp nếu không đủ chỗ]
  Scheduled --> Events[Trạng thái và lịch sử tự ghi]
  Events --> Dashboard[Tiến độ và gợi ý cập nhật]
```

1. Lấy hôm nay từ đồng hồ UTC server đổi sang múi giờ kế hoạch. Ngày thi phải cách hôm nay **1–180 ngày**; chỉ xếp từ hôm nay đến **ngày trước ngày thi**.
2. Mỗi ngày có ngân sách 1–480 phút. Hôm nay còn bị giới hạn bởi số phút thực còn lại tới nửa đêm địa phương; xử lý bằng UTC để tránh sai khi đổi DST.
3. Các kế hoạch còn trước ngày thi của cùng tài khoản dùng **cùng tên múi giờ IANA**. Ngày giao nhau dùng giới hạn ngày thấp nhất của các kế hoạch; trừ toàn bộ nhiệm vụ đang giữ chỗ, kể cả nhiệm vụ hoàn thành được giữ lại. Không tự dời lịch kế hoạch khác. Nếu ngân sách mới thấp hơn chỗ đã giữ, trả 409 yêu cầu điều chỉnh kế hoạch liên quan.
4. Thao tác đổi lịch khóa dòng user để tuần tự hóa các thay đổi ngân sách của tài khoản. Cơ chế khóa PostgreSQL cần integration test thật; SQLite không chứng minh tính đồng thời này.
5. Tạo khối công việc tối đa 25 phút, không lớn hơn giới hạn ngày dùng chung. Sắp giảm dần theo priority, sau đó ngày sớm nhất và key cố định. Đặt vào ngày đầu tiên đủ chỗ; không tách một khối đang tồn tại khi xếp lại, vì vậy có thể còn khoảng trống nhỏ.
6. Thiếu thời lượng thì giữ nhiệm vụ với scheduled_for=null và hiển thị số việc/phút chưa xếp. Không âm thầm bỏ nhiệm vụ hoặc nhồi quá lịch.

| Hoạt động | Quy tắc ưu tiên/khối lượng |
|---|---|
| Ôn câu sai | 110 + min(10, số lượt sai hợp lệ); chỉ khi câu trả lời hợp lệ gần nhất vẫn sai; khối tối đa 8 phút |
| Flashcard quá hạn/đến hạn | 90 + min(20, số ngày quá hạn); khối tối đa 3 phút |
| Flashcard sắp đến hạn trước ngày thi | 60; không xếp trước ngày đến hạn địa phương |
| Xem lại Quiz đã lưu | 20; khối tối đa 20 phút; phải có câu hỏi đã lưu |
| Đọc PDF | 10; ước lượng 2 phút/trang, tối thiểu 10 và tối đa 120 phút/PDF, chia khối phù hợp ngân sách |
| Nhiệm vụ bỏ lỡ/quá hạn khi xếp lại | Cộng 100 vào priority hiện có trong lượt phân bổ lại |

Mọi thời lượng trên là **ước lượng**, không phải dữ liệu thời gian đã học. Lý do gợi ý có ngày còn lại trước kỳ thi. Giữ nhiệm vụ đã hoàn thành khi làm mới, nhưng một vòng Flashcard mới (version mới) hoặc lần làm Quiz mới sai tiếp được phép tạo gợi ý mới. Không coi hoàn thành nhiệm vụ là đã làm Quiz đúng hoặc đã thực sự đánh giá Flashcard.

Phạm vi mỗi lượt: tối đa 20 PDF, 50 Quiz, 500 lượt làm Quiz gần nhất, 200 thẻ ưu tiên đến hạn và 1.000 nhiệm vụ mới. Vượt số nhiệm vụ thì từ chối có thông báo, không làm mất dữ liệu. Dữ liệu answers hỗ trợ `{question_uuid: option_index_0_based}`; entry không hợp lệ được bỏ qua. QuizQuestion chưa có topic, nên không suy diễn chủ đề hoặc kết luận năng lực từ mẫu ít.

## 3. API mới

Tất cả cần Bearer authentication. `/study/status` chỉ đọc cấu hình; API nghiệp vụ trả 503 khi STUDY_PLANS_ENABLED=false. Owner khác trả 404; input sai 422; version/ngân sách/quan hệ xung đột trả 409.

| Method | Endpoint | Chức năng |
|---|---|---|
| GET | `/study/status` | Trạng thái tính năng, trạng thái Flashcard để mở nhanh |
| GET | `/study/dashboard?timezone=...` | Ngày/múi giờ kế hoạch, số việc hôm nay, quá hạn, chưa xếp lịch |
| GET / POST | `/study/plans` | Danh sách / tạo kế hoạch |
| GET / PATCH / DELETE | `/study/plans/{id}` | Chi tiết và tiến độ / chỉnh kế hoạch với version / xóa |
| POST | `/study/plans/{id}/reschedule` | Xếp lại nhiệm vụ chưa hoàn thành từ hôm nay |
| GET | `/study/plans/{id}/tasks` | Lọc day hoặc unscheduled, phân trang |
| GET | `/study/plans/{id}/calendar?start=...&end=...` | Tổng hợp từng ngày, tối đa 62 ngày/lượt |
| GET | `/study/plans/{id}/suggestions` | Tối đa 20 gợi ý quy tắc từ dữ liệu hiện tại |
| GET | `/study/plans/{id}/sessions` | Lịch sử tiến độ và điều chỉnh, gồm cả nhiệm vụ archive |
| GET | `/study/tasks/{id}` | Chi tiết nhiệm vụ, môn và nguồn |
| POST | `/study/tasks/{id}/progress` | Status, expected_version, request_id, actual_minutes tùy chọn |
| GET | `/study/quizzes/{id}?question_id=...` | Xem lại tối đa 200 câu đã lưu, đáp án/giải thích và trang hợp lệ |

PATCH kế hoạch tạo generation mới cho phần chưa hoàn thành và giữ phần đã xong. Nút cập nhật từ dữ liệu học mới gọi cùng API PATCH với cấu hình hiện tại. Reschedule giữ task ID và ghi sự kiện lịch mới. Retry progress cùng request_id/payload trả cùng sự kiện, không tăng tiến độ hoặc thời gian hai lần. API xem Quiz không nộp bài, không chấm điểm và không tạo QuizResult.

## 4. File tạo/chỉnh sửa

**Backend mới:**

- `app/models/study_plans.py`
- `app/schemas/study_plans.py`
- `app/services/study_scheduler.py`
- `app/services/study_recommendations.py`
- `app/services/study_plans.py`
- `app/api/study_plans.py`
- `migrations/versions/20261130_0003_study_plans.py`
- `scripts/upgrade_study_plans_test.py`
- `tests/test_study_plans.py`, `tests/test_neon_study_plans.py`

**Backend chỉnh:** `app/models/__init__.py`, `app/api/router.py`, `app/core/config.py`, `.env.example`; `app/api/flashcards.py` để trả 409 có ý nghĩa khi thẻ/bộ đang được kế hoạch tham chiếu; `testing/database.py`, `scripts/check_test_database.py`, `scripts/upgrade_flashcards_test.py`, `scripts/audit_flashcard_schema.py`; tests metadata/safety/fixture Flashcard; `requirements.txt` khai báo tzdata cho Windows (đã có phiên bản 2026.6 trong lock và môi trường, không cài thêm dịch vụ).

**Frontend mới:**

Server test `scripts/run_test_backend.py` cũng được bổ sung kiểm tra schema theo các feature đang bật; từ chối khởi động nếu bật lộ trình/Flashcard mà target test chưa có migration tương ứng.

- `src/services/studyPlans.ts`
- `src/features/study/dateMath.ts`, `components.tsx`
- `DashboardScreen.tsx`, `PlanFormScreen.tsx`, `PlanDetailScreen.tsx`, `TaskDetailScreen.tsx`, `QuizReviewScreen.tsx` trong `src/features/study/`
- Routes `src/app/(tabs)/study.tsx`, `src/app/study/new.tsx`, `study/plans/[id].tsx`, `study/edit/[id].tsx`, `study/tasks/[id].tsx`, `study/quizzes/[id].tsx`
- `tests/study-plans-client.test.mjs`

**Frontend chỉnh:** root Stack, Tabs layout, HomeScreen thêm đường dẫn lộ trình, package.json thêm `test:study`. Không thêm native dependency hoặc đổi framework.

**Tài liệu:** báo cáo này, [migration cần duyệt](STUDY_PLANS_MIGRATION_REVIEW.md), README và hướng dẫn preflight TEST. Không sửa `.env` thật, biến môi trường Windows, không commit/push. Build/artifact nằm trong thư mục đã ignore.

## 5. Migration đề xuất và tác động

**`20261130_0003` → phụ thuộc `20261130_0002` → `20261127_0001`.** Chưa áp dụng migration trong lượt này. Hai file cũ giữ nguyên hash:

```text
0001: ecc0200924e708d998cecf28697c2c97809344d209cafe147b91239985c245aa
0002: f5037925087e054c0a88b89419f3316b57b16720e6b91cd07a99d51a395f9052
```

Ba bảng mới, không thêm bảng nối dư thừa:

| Bảng | Vai trò |
|---|---|
| study_plans | Owner, môn, tiêu đề, exam_date, timezone, daily_minutes, danh sách UUID tài liệu JSONB, version/generation, timestamps |
| study_tasks | Owner/plan, key nguồn theo generation, loại hoạt động, ngày nullable, thời lượng dự kiến, actual_minutes nullable, status, nguồn, priority/reason, version/is_active |
| study_sessions | Sự kiện trạng thái và lịch trước/sau, request_id duy nhất theo user, version, thời gian tự khai nếu có, lý do và timestamp |

Tăng từ 13 lên 16 bảng sau khi Flashcard đã có. Thêm 4 index thường và các constraint/unique/FK; không sửa cột bảng cũ, không thay vector hoặc extension. Migration lưu DDL cố định, không import model hiện tại khi chạy; kiểm thử so sánh DDL với model offline.

RESTRICT bảo vệ tài liệu/Quiz/câu hỏi/Flashcard đã được task tham chiếu, kể cả task archive. Muốn xóa nguồn phải xử lý kế hoạch liên quan; API Flashcard đã trả 409 rõ nguyên nhân. Xóa kế hoạch chủ động cascade task/session của chính kế hoạch, không xóa nguồn. Khi sửa kế hoạch chỉ archive phần chưa xong; không xóa dữ liệu lịch sử.

STUDY_PLANS_ENABLED mặc định false; không có auto-upgrade lúc import/startup. Công cụ TEST yêu cầu cờ áp dụng rõ ràng và **từ chối tự chạy chuỗi 0001→0002**: phải duyệt/xác nhận migration Flashcard riêng trước. Xem [quy trình duyệt](STUDY_PLANS_MIGRATION_REVIEW.md). Không chạy `alembic upgrade head` trên cấu hình production để thử.

## 6. Kiểm thử thực tế

| Kiểm tra | Kết quả |
|---|---|
| Toàn bộ backend, bật opt-in, warnings thành lỗi | **123 passed, 21 skipped** |
| Nhóm lộ trình | **18 passed**, gồm logic thuần, HTTP/SQL trên SQLite test bộ nhớ và migration offline |
| Tạo/sửa/xóa, lịch tuần/tháng, số ngày, ngân sách, backlog | **PASS cục bộ** |
| Xếp lại khi bỏ lỡ, giữ completed/history/phút tự khai sau archive | **PASS cục bộ** |
| Quyền A/B, version, idempotency progress, xung đột nguồn Flashcard | **PASS cục bộ** |
| Gợi ý từ QuizResult/Flashcard thực đã seed trong TEST bộ nhớ; vòng thẻ mới | **PASS cục bộ**, không dữ liệu mẫu ở app thật |
| Timezone, DST, qua ngày, còn ít phút hôm nay | **PASS logic thuần** |
| SQL PostgreSQL migration cố định/khớp model, không ALTER/DROP | **PASS offline** |
| `npm.cmd run test:study` | **5 passed**, service thật qua HTTP fixture + calendar date math |
| Tests frontend API/Flashcard hiện có | **10 passed** |
| Lint, TypeScript | **PASS**, không warning lint |
| Export web | **PASS** |
| Export Android | **PASS**, tạo bundle; chưa chạy trên điện thoại |
| Compileall / pip check | **PASS** / No broken requirements found |
| PostgreSQL integration và migration online | **NOT TESTED**, thiếu TEST_DATABASE_URL; 21 bài bị skip an toàn |
| Revision thực tế của Neon | **NOT VERIFIED**, audit chỉ đọc lỗi kết nối |
| Expo Go Android/iOS, tương tác màn hình thực tế | **NOT TESTED** |

SQLite chỉ là fixture test riêng trong bộ nhớ, không thay PostgreSQL trong ứng dụng. Unit tests không chứng minh row lock/concurrency/FK/migration online của PostgreSQL. Không ghi thử vào Neon production, kể cả dạng rollback. Không gọi AI thật hoặc tạo provider mock trong luồng sử dụng.

## 7. Chưa kiểm chứng/giới hạn

1. Cần database/branch test riêng và xác minh/duyệt cả migration Flashcard đang chờ lẫn migration lộ trình trước khi thử ghi.
2. Cần chạy 2 integration tests lộ trình và các bài Auth/PDF/Flashcard trên schema TEST mới, đặc biệt kiểm tra khóa đồng thời và quan hệ RESTRICT.
3. Chưa chạy Expo Go hoặc UI browser end-to-end. Các tests frontend mới kiểm tra HTTP/service/date math, không giả thành kiểm thử bấm màn hình thật.
4. Chưa có tạo/nộp/chấm Quiz; chỉ xem lại Quiz lưu sẵn. Chưa có topic ở Quiz nên không phân tích chủ đề ngữ nghĩa.
5. Không tối ưu packing toàn cục, không push notification, không timer tự đo, không đồng bộ offline; first-fit có thể để dư khoảng trống nhỏ. Ngày thi không được dùng để học và giới hạn 180 ngày là lựa chọn hiện tại.
6. Hoàn thành do người học tự đánh dấu; không đồng nghĩa đã thành thạo hoặc đã làm Quiz/đánh giá Flashcard. Thời gian tự khai tách khỏi ước tính và không được clamp để giả vờ luôn khớp kế hoạch.

## 8. Hướng dẫn Expo Go và mức hoàn thành

Sau khi duyệt schema và xác nhận test target theo [hướng dẫn database test](TEST_DATABASE_SETUP.md), áp dụng theo [quy trình migration riêng](STUDY_PLANS_MIGRATION_REVIEW.md). Không dùng DATABASE_URL production để chạy thử.

Terminal backend, **chỉ tiếp tục khi preflight đạt**:

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe scripts/check_test_database.py --require-study-plans
$env:STUDY_PLANS_ENABLED='true'
$env:FLASHCARDS_ENABLED='true'
$env:FLASHCARDS_AI_ENABLED='false'
$env:AI_ENABLED='false'
.\.venv\Scripts\python.exe scripts/run_test_backend.py --host 0.0.0.0 --port 18000
```

Terminal frontend, thay IP mẫu bằng IPv4 Wi-Fi máy tính:

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://<IP_WIFI_CUA_MAY_TINH>:18000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:18000'
npx.cmd expo start --clear
```

Điện thoại cùng Wi-Fi, Expo Go tương thích SDK 58. Đăng nhập TEST → Lộ trình → tạo kế hoạch, chọn môn/PDF, ngày thi và phút/ngày → xem tuần/tháng → mở nhiệm vụ/PDF/Flashcard/Quiz lưu sẵn → đánh dấu trạng thái, ghi phút nếu biết → xem tiến độ/lịch sử → thử xếp lại và làm mới dữ liệu. Không có Quiz thì không tạo số liệu giả để lấp chỗ trống. Thử tài khoản B để xác nhận không thấy dữ liệu A.

Mọi biến trên chỉ áp dụng terminal hiện tại; không thay PATH hoặc cấu hình Windows. Khi feature tắt/chưa migration, tab hiển thị thông báo chờ bật; các tính năng cũ tiếp tục độc lập. **PARTIAL** cho tới khi migration được xác minh, integration PostgreSQL và luồng Expo Go đã thực sự chạy đạt.
