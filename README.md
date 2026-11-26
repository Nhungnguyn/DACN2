# Tự Học AI — đồ án chuyên đề

Ứng dụng hỗ trợ tự học từ tài liệu môn học. **Giai đoạn hiện tại: 2 — giao diện và điều hướng với dữ liệu mẫu.** Chưa tích hợp Firebase, PDF hay API AI thật.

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

Quản lý mã nguồn bằng Git ở thư mục gốc, loại trừ Flutter SDK, venv, build và khóa bí mật. Không commit hoặc đẩy lên kho từ xa tự động. Chưa cấu hình Firebase hoặc khóa AI; các thông tin này chỉ bổ sung vào giai đoạn tương ứng.
