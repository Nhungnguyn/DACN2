# Báo cáo hoàn thiện Authentication — 30/11/2026

## Kết quả

Source đã có phần lớn Authentication từ các giai đoạn trước. Đợt này tái sử dụng phần đó, hoàn thiện lỗi và chạy kiểm chứng lại; không tạo project hoặc schema mới. Không dùng Firebase, không thêm AI và giữ nguyên môn học/PDF đã hoạt động.

Đã xác nhận đủ API `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me`; Argon2id; JWT access; hash SHA-256 của refresh token trong bảng hiện có; rotation và thu hồi; bảo vệ API theo user; giao diện đăng ký/đăng nhập, loading/lỗi, điều hướng theo phiên; SecureStore native và cookie HttpOnly web.

Refresh token hiện là opaque token ngẫu nhiên, không phải JWT. Mục đích là token gia hạn có entropy cao, chỉ so hash với record có hạn dùng/thu hồi; không cần đổi schema. Access JWT đã được bổ sung issuer/audience/jti. Access token stateless không bị hủy tức thời khi logout; refresh đã bị thu hồi không thể cấp phiên mới.

## Các thay đổi cụ thể

- `backend/app/core/security.py`: xử lý hash Argon2 hỏng, kiểm tra dummy hash khi không có tài khoản, từ chối placeholder secret, bổ sung và kiểm tra issuer/audience/jti của JWT.
- `backend/app/services/auth.py`: kiểm tra cấu hình tập trung, thông báo login chung cho tài khoản không tồn tại/sai mật khẩu, nâng hash khi tham số Argon2 cần cập nhật.
- `backend/app/schemas/auth.py`: giới hạn email/mật khẩu/refresh token và từ chối trường ngoài schema như role.
- `backend/app/api/auth.py`: kiểm tra Origin, chặn cookie thiếu nguồn tin cậy, xóa cookie trong response refresh bị thu hồi, không cache token/hồ sơ.
- `mobile-rn/src/auth/AuthContext.tsx`: loại thao tác apply phiên trùng lặp; reset đồng thời user, access token và ref khi hết phiên; giữ cơ chế refresh đồng thời và xử lý mạng đang có.
- `mobile-rn/src/app/index.tsx`, `register.tsx`: chặn submit lặp khi loading, giới hạn độ dài, khóa input trong tác vụ, bỏ password khỏi state khi thành công.
- `mobile-rn/src/components/AppTextField.tsx`: thêm nhãn accessibility cho input.
- `backend/tests/test_auth_security.py`: 11 kiểm thử bổ sung, gồm 5 biến thể validation.
- `mobile-rn/scripts/browser-library-test.mjs`: thêm `--auth-check` kiểm tra login sai/đúng, email trùng khác hoa/thường, mất mạng lúc logout và URL bảo vệ.
- Thêm tài liệu `docs/PHASE_4_AUTH_GUIDE.md`, `PHASE_4_AUTH_REPORT.md` và liên kết hướng dẫn ở README.

Không sửa `.env` hay hiển thị secret. Các dependency cần thiết đã có, không phải cài lại hoặc đổi framework.

## Kết quả thực tế ngày 30/11

| Kiểm tra | Kết quả |
|---|---|
| Nhóm Auth unit/HTTP mock DB | 14 passed |
| Toàn bộ pytest, bật Neon integration, `-W error` | **37 passed** |
| Lint Expo | Đạt |
| TypeScript `tsc --noEmit` | Đạt |
| Export Expo Web cho E2E | Đạt |
| Chrome đăng ký và trang chủ bảo vệ | Đạt |
| Chrome access token hết hạn tự refresh | Đạt |
| Chrome refresh cookie khôi phục sau reload | Đạt |
| Chrome login sai và login đúng với email viết hoa | Đạt |
| Chrome logout khi mất mạng, rồi thử lại | Đạt |
| Chrome đăng ký email trùng khác hoa/thường | Đạt |
| Chrome URL bảo vệ sau logout | Đạt |
| Hồi quy tạo môn/upload PDF/trích xuất/xóa | Đạt |
| Android/iOS/Expo Go thực tế | Chưa kiểm chứng; ADB hiện không có thiết bị kết nối |

Test Neon xác minh user có trong PostgreSQL trong transaction thật, mật khẩu chỉ ở dạng Argon2id, refresh token chỉ ở dạng hash, CITEXT chống trùng email, rotation/logout và token hết hạn. Unit test dùng FakeSession được ghi rõ, không trình bày thành bằng chứng PostgreSQL. Các transaction test được rollback, không xóa dữ liệu người dùng hiện có.

Chrome sử dụng React Native Web thực, FastAPI và Neon thật; server test dùng transaction rollback. Ảnh của lượt này ở `backend/.test-artifacts/browser-664ad6b1-255a-4bde-af88-59e7fa8f02ca/`, có `auth-login.png`. Đây là tài khoản và nội dung test, không phải dữ liệu học tập của người dùng.

Revision vẫn là `20261127_0001`, migration có SHA-256 không thay đổi:

```text
ecc0200924e708d998cecf28697c2c97809344d209cafe147b91239985c245aa
```

Rà source React Native không phát hiện DATABASE_URL, JWT secret, Firebase, AsyncStorage hoặc localStorage. Không sửa schema, chạy reset/downgrade hoặc commit/push.

## Chạy thử và giới hạn

Xem [hướng dẫn Authentication](PHASE_4_AUTH_GUIDE.md) để chạy backend, Expo Go/Chrome, thiết lập URL LAN và lặp lại test case. Source/backend và luồng Chrome đã kiểm chứng. Chưa kết luận SecureStore và vòng đời app native đã đạt khi chưa chạy trên điện thoại/Expo Go.
