# Tự Học AI — đồ án chuyên đề

Ứng dụng hỗ trợ tự học từ tài liệu môn học. **Hiện tại: Giai đoạn 6 — AI RAG trên React Native/Expo, FastAPI và Neon PostgreSQL/pgvector; không dùng Firebase.** Flutter cũ được giữ làm bản dự phòng.

## Chạy bản hiện tại

Đã tích hợp Gemini bằng SDK Python chính thức, giữ OpenAI/mock. Backend chọn Gemini nhưng AI vẫn tắt; chưa gọi API thật. Xem [cấu hình Gemini, kiểm thử và lưu ý model/Free Tier](docs/GEMINI_INTEGRATION_REPORT.md).

Đã bổ sung tóm tắt toàn bộ PDF/khoảng trang và Quiz với chấm điểm backend, snapshot lịch sử, ôn câu sai. Kiểm thử dùng AI mock; chưa kiểm chứng Expo Go, AI thật hoặc PostgreSQL test branch. Không có migration mới. Xem [báo cáo tóm tắt PDF và Quiz](docs/SUMMARY_QUIZ_REPORT.md).

Đã bổ sung lộ trình ôn thi theo quy tắc, lịch tuần/tháng và tiến độ tự ghi. **Migration `20261130_0003` phụ thuộc Flashcard `0002`, đang chờ duyệt; chưa áp dụng trong lượt này.** Tính năng mặc định tắt, không gọi OpenAI. Xem [báo cáo lộ trình](docs/STUDY_PLANS_REPORT.md) và [đề xuất migration](docs/STUDY_PLANS_MIGRATION_REVIEW.md).

Flashcard đã được rà soát lại theo một bộ model/schema chuẩn; hai migration giữ nguyên. Xem [báo cáo hoàn thiện và kiểm thử mới nhất](docs/FLASHCARDS_COMPLETION_REPORT.md). Database test và xác minh migration thực tế vẫn còn thiếu; chưa chạy AI tính phí.

Đã bổ sung code Flashcard, lịch ôn và thống kê từ kết quả trắc nghiệm. **Migration `20261130_0002` đang chờ duyệt, chưa áp dụng; Flashcard mặc định tắt.** Xem [báo cáo](docs/FLASHCARDS_REPORT.md) và [đề xuất migration](docs/FLASHCARDS_MIGRATION_REVIEW.md) trước khi chạy upgrade.

Giai đoạn 6 có dịch vụ embedding/retrieval/chat, lịch sử và giao diện kết nối API. AI mặc định tắt; chưa gọi dịch vụ trả phí. **Đánh giá: PARTIAL**, cần database test, chấp thuận AI thật và kiểm tra Expo Go. Xem [báo cáo và hướng dẫn Giai đoạn 6](docs/PHASE_6_RAG_REPORT.md).

Giai đoạn 5 đã bổ sung mở/tải PDF và guard database test riêng. **Đánh giá mới: PARTIAL**, còn chờ test branch và Expo Go. Xem [báo cáo ngày 30/11](docs/PHASE_5_VERIFICATION_2026_11_30.md) và [hướng dẫn tạo cấu hình test](docs/TEST_DATABASE_SETUP.md). Không chạy dữ liệu thử trên production.

Authentication đã được rà soát lại ngày 30/11/2026: xem [hướng dẫn đăng ký/đăng nhập](docs/PHASE_4_AUTH_GUIDE.md) và [báo cáo kiểm thử Auth](docs/PHASE_4_AUTH_REPORT.md). Các chức năng Giai đoạn 5 tiếp tục được giữ nguyên.

Xem [hướng dẫn Giai đoạn 5](docs/PHASE_5_GUIDE.md) và [báo cáo kiểm thử](docs/PHASE_5_REPORT.md). Backend dùng `.venv` trong `backend`; giao diện nằm ở `mobile-rn`.

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Terminal thứ hai:

```powershell
cd D:\DACN2\mobile-rn
npx.cmd expo start --clear
```

Mở Expo Go tương thích SDK 58, quét QR. API cho điện thoại lấy từ `mobile-rn/.env` (IP LAN của máy tính); không có database URL hoặc JWT secret trong frontend. Đăng nhập, thêm môn học rồi chọn PDF. Các hướng dẫn Flutter dưới đây là tài liệu bản cũ.

## Cấu trúc

```text
D:\DACN2\
  flutter\              SDK có sẵn, không chỉnh sửa
  mobile\               Project Flutter hiện có
    lib\main.dart       Ứng dụng mẫu cũ, giữ nguyên
    lib\main_study.dart  Điểm chạy đồ án mới
    lib\app\            MaterialApp
    lib\demo\           Model, repository và màn hình minh họa Giai đoạn 2
    lib\core\theme\     Theme Material 3
    lib\features\       Shell và trang chủ
    lib\shared\widgets\ Trạng thái dùng chung
  backend\              FastAPI, môi trường .venv ở ổ D
  docs\                 Yêu cầu, kế hoạch, API, báo cáo kiểm tra
  diagrams\             Sơ đồ kiến trúc
```

## Chạy Flutter trên Chrome

Mở PowerShell trong VS Code:

```powershell
cd D:\DACN2\mobile
& 'D:\DACN2\flutter\bin\flutter.bat' pub get
& 'D:\DACN2\flutter\bin\flutter.bat' run -d chrome -t lib/main_study.dart
```

Nếu terminal đã nhận PATH, có thể dùng `flutter` thay đường dẫn đầy đủ. Không cần cài Visual Studio để chạy Chrome hoặc Android. Mở thư mục gốc `D:\DACN2` trong VS Code có thể chọn cấu hình `Tự Học AI — Chrome` trong Run and Debug (cần extension Flutter/Dart).

**Lưu ý:** `flutter run` không có `-t` sẽ chạy ứng dụng đếm mẫu cũ. Điểm chạy `main_study.dart` hiện mở Giai đoạn 2. Chọn **Khám phá bản minh họa** để vào ứng dụng mà không nhập thông tin tài khoản. Mọi dữ liệu đều có nhãn mẫu, chỉ lưu trong RAM. Xem [kịch bản demo](docs/DEMO_GUIDE.md).

## Chạy Android

```powershell
cd D:\DACN2\mobile
& 'D:\DACN2\flutter\bin\flutter.bat' emulators
& 'D:\DACN2\flutter\bin\flutter.bat' emulators --launch Pixel_10
& 'D:\DACN2\flutter\bin\flutter.bat' devices
```

Chờ máy ảo boot xong và thiết bị có trạng thái online. Thay ID dưới đây bằng ID thực tế từ `devices`:

```powershell
& 'D:\DACN2\flutter\bin\flutter.bat' run -d emulator-5554 -t lib/main_study.dart
```

Nếu máy ảo báo offline, mở Android Studio > Device Manager và khởi động lại máy ảo; chỉ chạy khi `flutter devices` nhận thiết bị Android. Không chọn Wipe Data nếu cần giữ dữ liệu máy ảo. Điện thoại thật cần USB debugging và chấp thuận kết nối trên điện thoại.

## Chạy backend

Xem [backend/README.md](backend/README.md). Terminal riêng:

```powershell
cd D:\DACN2\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --no-cache-dir -r requirements-lock.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Nếu `.venv` đã có thì bỏ qua lệnh tạo. Không cần kích hoạt venv hay đổi execution policy của Windows. Truy cập `http://127.0.0.1:8000/health` và `http://127.0.0.1:8000/docs`.

Mobile Giai đoạn 1–2 chạy độc lập, chưa gọi backend. Khi kết nối ở giai đoạn sau, Android Emulator dùng `10.0.2.2` để truy cập máy Windows; không dùng `localhost` của emulator. Điện thoại thật cần cấu hình mạng riêng. Chưa mở firewall hoặc public backend trong giai đoạn này.

## Kiểm tra

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m pytest -q

cd D:\DACN2\mobile
& 'D:\DACN2\flutter\bin\flutter.bat' analyze
& 'D:\DACN2\flutter\bin\flutter.bat' test
& 'D:\DACN2\flutter\bin\flutter.bat' build web -t lib/main_study.dart
```

Không coi build thành công hoặc widget test là đã kiểm thử trực tiếp trên Android. Kết quả từng đợt được ghi trong [Giai đoạn 1](docs/PHASE_1_REPORT.md) và [Giai đoạn 2](docs/PHASE_2_REPORT.md).

## Tài liệu

- [Yêu cầu và đề xuất dữ liệu](docs/REQUIREMENTS.md)
- [Kế hoạch 9 giai đoạn](docs/IMPLEMENTATION_PLAN.md)
- [Hợp đồng API hiện tại](docs/API.md)
- [Sơ đồ hệ thống](diagrams/system.md)
- [Kế hoạch chuyển sang React Native + PostgreSQL](docs/MIGRATION_PLAN.md)
- [Đề xuất PostgreSQL và pgvector](docs/POSTGRESQL_PGVECTOR_DESIGN.md)

Quản lý mã nguồn bằng Git ở thư mục gốc, loại trừ Flutter SDK, venv, build và khóa bí mật. Không commit hoặc đẩy lên kho từ xa tự động. Kiến trúc mới không sử dụng Firebase.
