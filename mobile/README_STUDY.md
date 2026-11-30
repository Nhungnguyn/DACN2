# Flutter đồ án — Giai đoạn 2

Giữ nguyên `lib/main.dart`, `test/widget_test.dart`, pubspec và README cũ. Chạy đồ án bằng:

```powershell
cd D:\DACN2\mobile
& 'D:\DACN2\flutter\bin\flutter.bat' run -d chrome -t lib/main_study.dart
```

`lib/app/study_demo_app.dart` là ứng dụng hiện tại, `lib/demo` chứa model, dữ liệu mẫu, repository trong RAM, widget và màn hình chia theo tính năng. `core/theme` chứa theme Material 3. `lib/app/study_app.dart`, `lib/features` và các kiểm thử Giai đoạn 1 vẫn giữ nguyên. Thanh điều hướng dưới dùng cho màn hình hẹp, NavigationRail từ 840 logical pixels, mở rộng nhãn từ 1100 pixels. Nội dung cuộn được và giới hạn độ rộng đọc.

Flutter SDK hiện tại tách Material UI thành package `material_ui`, đã có trong pubspec hiện tại. Khung mới dùng cùng package, không sửa hoặc tải lại SDK, không thêm dependency mới. Nội dung Giai đoạn 2 có nhãn **DỮ LIỆU MẪU**: tài liệu là văn bản soạn sẵn, chat/tóm tắt/quiz theo kịch bản, không phải kết quả AI. Không nhập mật khẩu thật vào biểu mẫu minh họa. Lịch sử chỉ ghi thao tác thực hiện trong phiên, không dựng sẵn thành tích học tập.

```powershell
& 'D:\DACN2\flutter\bin\flutter.bat' analyze
& 'D:\DACN2\flutter\bin\flutter.bat' test
& 'D:\DACN2\flutter\bin\flutter.bat' build web -t lib/main_study.dart
```

Bài kiểm thử cũ tiếp tục kiểm tra ứng dụng mẫu. `test/study_app_test.dart` kiểm tra khung Giai đoạn 1. `test/demo_app_test.dart` và `test/demo_repository_test.dart` kiểm tra luồng Giai đoạn 2. Widget kiểm thử không thay thế chạy trực tiếp trên thiết bị Android. Xem [kịch bản demo](../docs/DEMO_GUIDE.md).

Chưa gọi backend PostgreSQL hoặc AI trong bản demo này. Xem [README gốc](../README.md) để chạy Android và backend.
