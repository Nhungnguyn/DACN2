# Kịch bản kiểm tra Giai đoạn 2

## Mở ứng dụng

```powershell
cd D:\DACN2\mobile
& 'D:\DACN2\flutter\bin\flutter.bat' run -d chrome -t lib/main_study.dart
```

Nếu đang chạy khung Giai đoạn 1, dừng bằng `q` rồi chạy lại lệnh này. Backend không bắt buộc cho bản minh họa. Chọn **Khám phá bản minh họa**, không cần nhập tài khoản. Splash chỉ là màn hình thương hiệu ngắn, không giả lập kết nối dịch vụ.

## Luồng thao tác

1. **Đăng nhập/đăng ký:** thử bỏ trống hoặc email sai để thấy validation. Có thể nhập email `an@example.com` và chuỗi mẫu `demo123` để xem luồng. Không dùng mật khẩu thật. Chưa tạo tài khoản và không gửi thông tin này lên mạng.
2. **Trang chủ:** xem các số đếm từ bộ dữ liệu mẫu: 3 môn, 3 tài liệu; hoạt động trong phiên ban đầu là 0. Chọn thẻ môn học hoặc tài liệu để chuyển trang.
3. **Môn học:** tìm theo tên, thêm môn học trong phiên; mở môn vừa thêm để thấy trạng thái chưa có tài liệu. Mở Cơ sở dữ liệu để xem tài liệu mẫu.
4. **Tài liệu:** tìm kiếm theo tên, lọc theo môn. Mở `Nhập môn mô hình quan hệ`; chuyển Trang sau/Trang trước. Đây là nội dung văn bản mẫu, chưa phải trình đọc PDF.
5. **Tóm tắt:** xem các ý soạn sẵn và nguồn trang mẫu. Chưa có yêu cầu API AI nào được gửi.
6. **Hỏi đáp:** bấm câu hỏi gợi ý để nhận phản hồi soạn sẵn đúng tài liệu đó. Câu khác sẽ được thông báo chưa có phản hồi mẫu, không tự suy đoán. Hội thoại lưu riêng theo tài liệu trong phiên.
7. **Trắc nghiệm:** chọn đầy đủ đáp án, bấm Nộp bài mẫu. Xem điểm tính từ lựa chọn của bạn, đáp án và giải thích; có thể Làm lại. Không giả vờ đây là quiz AI tạo.
8. **Lịch sử:** xác nhận các thao tác vừa làm xuất hiện; không có lịch sử dựng sẵn. Thời gian hiển thị theo đồng hồ thiết bị của phiên đang chạy.
9. **Tải PDF:** chọn nội dung mẫu, xem trước luồng, mở tài liệu. Màn hình luôn thông báo chưa có file nào được tải lên, không yêu cầu quyền truy cập file.
10. **Hồ sơ:** thử trạng thái Bình thường/Trống/Lỗi/Đang tải; mở danh sách môn/tài liệu để quan sát. Lỗi có nút Thử lại. Trạng thái Đang tải là mô phỏng liên tục; về Hồ sơ chọn Bình thường để dừng.
11. **Thoát phiên:** về màn hình auth, dữ liệu thêm trong phiên, hội thoại và lịch sử được đặt lại. Tải lại trình duyệt cũng đặt lại mọi dữ liệu.

## Kiểm tra responsive

- Màn hình nhỏ: thanh điều hướng dưới; ở dưới 400 px chỉ hiện nhãn mục đang chọn.
- Màn hình từ 840 px: NavigationRail; từ 1100 px: hiện nhãn mở rộng.
- Thu hẹp xuống 320 px và tăng chữ 150%, kiểm tra nội dung cuộn, bộ lọc và biểu mẫu.
- Android: khởi động emulator, xác nhận `flutter devices` nhận Android online, rồi dùng `flutter run -d <ID> -t lib/main_study.dart`. Widget test kích thước điện thoại không thay thế bước này.

## Giới hạn

Không có upload PDF thật, AI, lưu trữ bền vững hoặc tài khoản thật. Đây là bộ giao diện demo Flutter hiện có; backend `/health` vẫn độc lập Giai đoạn khởi tạo. Kiến trúc React Native/PostgreSQL mới chưa triển khai chức năng tương ứng.
