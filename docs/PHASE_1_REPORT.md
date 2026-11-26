# Báo cáo Giai đoạn 1

Ngày thực hiện: 26/11/2026. Chỉ triển khai Giai đoạn 1 theo yêu cầu; chưa bắt đầu Giai đoạn 2.

## Kiểm kê trước thay đổi

- Thư mục gốc chỉ có `flutter/` và `mobile/`; chưa có backend, docs hoặc kho Git gốc.
- Đã đọc danh sách file project Flutter và nội dung main, pubspec, test, analyzer, gitignore, README. Không có AGENTS.md áp dụng được tìm thấy trong phần source đồ án.
- SDK có `bin/flutter.bat`, chạy được Flutter **3.50.1**, Dart **3.14.0**.
- Python **3.10.9**, pip **22.3.1**, Git có sẵn; FastAPI/Uvicorn/pytest chưa được cài trong Python hiện tại.
- Android SDK tại `D:\Android\Sdk`, Android Studio/JDK tại `D:\Android Studio`; doctor xác nhận toolchain Android và giấy phép đạt.
- Chrome được nhận diện. Android emulator `emulator-5554` đang offline ở lần kiểm tra này, chưa chạy thử app Android.
- Doctor còn cảnh báo PATH của tiến trình kiểm tra chưa có flutter/dart và chưa có Visual Studio cho Windows desktop. Không thay đổi PATH hoặc cấu hình hệ thống. Dùng đường dẫn SDK đầy đủ để chạy các lệnh.
- Ổ C còn khoảng 10 GB lúc bắt đầu; venv Python được tạo trong thư mục backend trên ổ D, pip dùng `--no-cache-dir`.

## Những file được bổ sung

Không thay nội dung `mobile/lib/main.dart`, `mobile/test/widget_test.dart`, pubspec, README hoặc cấu hình native hiện có.

| Nhóm | File nguồn/cấu hình mới |
|---|---|
| Gốc | `.gitignore`, `.vscode/launch.json`, `README.md`; khởi tạo `.git` cục bộ, chưa commit/remote |
| Flutter | `mobile/lib/main_study.dart`, `lib/app/study_app.dart`, `lib/core/theme/app_theme.dart`, `lib/features/home/home_page.dart`, `lib/features/shell/study_shell.dart`, `lib/shared/widgets/content_state.dart` |
| Kiểm thử/hướng dẫn Flutter | `mobile/test/study_app_test.dart`, `mobile/README_STUDY.md` |
| Backend | `backend/app/main.py`, `app/core/config.py`, `app/api/router.py`, `app/api/health.py`, `app/schemas/health.py`, các `__init__.py` |
| Phụ thuộc/kiểm thử backend | `backend/requirements.txt`, `requirements-dev.txt`, `requirements-lock.txt`, `pytest.ini`, `tests/test_health.py`, `scripts/smoke_health.py`, `README.md` |
| Tài liệu | `docs/REQUIREMENTS.md`, `IMPLEMENTATION_PLAN.md`, `API.md`, `PHASE_1_REPORT.md`, `diagrams/system.md` |

`.venv`, cache kiểm thử và build là sản phẩm chạy công cụ, đã được loại khỏi Git. Kiểm tra `git check-ignore` xác nhận Flutter SDK, venv, build web và `.dart_tool` được bỏ qua.

## Kết quả kiểm tra thực tế

| Lệnh/kiểm tra | Kết quả |
|---|---|
| `flutter --version` bằng đường dẫn SDK | Thành công, Flutter 3.50.1 / Dart 3.14.0 |
| `flutter doctor -v` | Chạy được; Android toolchain, Chrome, network đạt; còn cảnh báo PATH, thiếu Visual Studio và thiết bị offline như trên |
| `flutter devices` | Có Chrome, Edge, Windows; emulator offline |
| `python -m venv backend/.venv` | Thành công |
| `.venv/Scripts/python -m pip install --no-cache-dir -r requirements-dev.txt` | Thành công; cài vào venv riêng |
| `.venv/Scripts/python -m pip check` | `No broken requirements found.` |
| `.venv/Scripts/python -m pytest -q -W error` | **2 passed**, không có warning |
| `.venv/Scripts/python scripts/smoke_health.py` | Uvicorn chạy thật, **HTTP 200**, JSON đúng hợp đồng; script dừng tiến trình sau kiểm tra |
| `dart format` cho source/test mới | Thành công |
| `flutter analyze --no-pub` | **No issues found** |
| `flutter test --no-pub` | **4 tests passed**: gồm bài counter cũ và 3 bài kiểm thử khung mới |
| `flutter build web --no-pub -t lib/main_study.dart` | **Thành công**, `Built build/web`, 277 giây; Wasm dry run cũng đạt |

Lần pytest ban đầu có cảnh báo Starlette khuyến nghị `httpx2`; đã bổ sung client phù hợp vào yêu cầu phát triển, cập nhật lock và chạy lại với `-W error` thành công. Không sửa thư viện bên thứ ba.

Health response quan sát được qua HTTP:

```json
{"status":"ok","service":"study-assistant-api","version":"0.1.0"}
```

TestClient và HTTP smoke test không xác thực Firebase hoặc nhà cung cấp AI. Widget test chạy trong môi trường test Flutter, không phải bằng chứng đã chạy app trên điện thoại. Chưa kiểm tra tương tác thủ công trên Chrome hoặc Android.

## Cách chạy

Xem README ở thư mục gốc: chạy Chrome/Android với `-t lib/main_study.dart`; backend dùng `.venv/Scripts/python -m uvicorn app.main:app`. Giao diện và backend độc lập trong giai đoạn này.

## Đã hoàn thành và giới hạn

- Có cấu trúc đồ án, tài liệu yêu cầu/kế hoạch và sơ đồ phân biệt chức năng đã có với phần dự kiến.
- FastAPI có response schema, router theo chức năng, `/health`, OpenAPI và kiểm thử.
- Khung Flutter Material 3 có theme, trang chủ, điều hướng responsive và trạng thái tái sử dụng; không bịa dữ liệu học tập.
- Source cũ được giữ; SDK không bị chỉnh sửa thủ công. Không thay biến môi trường Windows.
- Chưa có Firebase, upload/đọc PDF, AI, RAG, quiz thật, lịch sử hoặc tài khoản. Security rules chỉ được mô tả dưới dạng đề xuất trong REQUIREMENTS.

## Công việc Giai đoạn 2 (chưa triển khai)

1. Thống nhất luồng màn hình, nhãn điều hướng và tiêu chí từng màn hình.
2. Thiết kế các màn hình đăng nhập/đăng ký, môn học, tài liệu, học tập và hồ sơ theo phạm vi đã xác định.
3. Tổ chức model/repository cho dữ liệu mẫu, có nhãn rõ ràng; chưa giả vờ kết nối Firebase.
4. Kiểm tra loading/empty/error, điều hướng và responsive trên Chrome và Android online.
5. Chỉ xác lập UC01–UC13 sau khi có đặc tả chính thức. Tích hợp tài khoản thật thuộc Giai đoạn 3.
