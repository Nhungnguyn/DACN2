# Authentication — React Native/Expo + FastAPI + Neon

Đã rà soát và hoàn thiện ngày 30/11/2026. Sử dụng source hiện có, không thay schema/migration `20261127_0001`, không dùng Firebase. Chức năng môn học/PDF của Giai đoạn 5 tiếp tục được giữ nguyên.

## 1. Thiết kế

- `users.id` là UUID do backend sinh; email dùng CITEXT và unique constraint để chống trùng kể cả khác chữ hoa/thường.
- Mật khẩu băm Argon2id. Không lưu plaintext, không trả `password_hash` trong hồ sơ.
- Access token là JWT HS256, mặc định 15 phút; kiểm tra chữ ký, hạn dùng, issuer, audience và loại token. Mỗi token có `jti` riêng.
- Refresh token là chuỗi ngẫu nhiên 48 byte (opaque token, không phải JWT). Database chỉ lưu SHA-256 của token, `user_id`, `expires_at`, `revoked_at` và thời gian tạo trong bảng `refresh_tokens` hiện có.
- Mỗi lần refresh khóa row, thu hồi token cũ và cấp token mới trong cùng transaction; dùng lại token cũ bị từ chối.
- Native: refresh token trong Expo SecureStore; access token chỉ ở RAM. Web: refresh token trong cookie HttpOnly/SameSite, không lưu token nhạy cảm trong AsyncStorage, localStorage hoặc sessionStorage.
- Các request nghiệp vụ gặp 401 sẽ gia hạn một lần và thử lại một lần; các request refresh đồng thời trong ứng dụng được gom chung.
- Đăng xuất thu hồi refresh token; chỉ xóa phiên phía client sau khi gọi backend thành công. Mất mạng thì hiển thị lỗi và cho thử lại.
- Access JWT là stateless: logout không hủy ngay JWT đã phát; token đó còn có thể dùng tới hết TTL. Muốn thu hồi tức thời mọi access token cần thiết kế bổ sung session/denylist; chưa thay schema để làm việc đó.

## 2. Cấu trúc

```text
backend/app/
  core/security.py       Argon2id, JWT, hash refresh token
  schemas/auth.py        Validation và response profile/token
  services/auth.py       Register, login, rotation và revoke
  api/auth.py            HTTP, cookie, kiểm tra Origin
  api/dependencies.py    Bearer token và người dùng hiện tại

mobile-rn/src/
  app/index.tsx          Màn hình đăng nhập
  app/register.tsx       Màn hình đăng ký
  app/_layout.tsx        Điều hướng theo phiên và loading khôi phục
  auth/AuthContext.tsx   Phiên, refresh, logout và xử lý mạng
  services/api.ts        HTTP client, timeout, lỗi API
  services/auth-storage.ts  SecureStore native, cookie do trình duyệt quản lý
  components/           Input/button tái sử dụng
```

## 3. Chạy backend

Giữ nguyên `backend/.env` đã cấu hình. Chỉ các biến backend chứa `DATABASE_URL` và `JWT_SECRET_KEY`; không sao chép chúng vào frontend. Khóa thiếu, quá ngắn hoặc còn giá trị `REPLACE_...` sẽ bị từ chối. Không cần chạy migration mới.

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Nếu chỉ thử trên trình duyệt cùng máy, có thể dùng `--host 127.0.0.1`. Không tự mở firewall hoặc đổi cấu hình Windows. Xem Swagger tại `http://localhost:8000/docs`.

## 4. Chạy giao diện

Trong `mobile-rn/.env`, `EXPO_PUBLIC_API_URL` phải là URL backend truy cập được từ thiết bị: IP LAN của máy tính cho điện thoại, hoặc `10.0.2.2` cho Android Emulator. Không dùng localhost cho điện thoại thật. IP Wi-Fi có thể đổi, kiểm tra bằng `ipconfig`.

Web cùng máy sử dụng `EXPO_PUBLIC_WEB_API_URL=http://localhost:8000` và mở Expo Web bằng hostname `localhost`. Cookie yêu cầu hostname/site nhất quán; không trộn frontend localhost với API IP LAN. Origin trình duyệt phải khớp `CORS_ORIGINS` ở backend.

```powershell
cd D:\DACN2\mobile-rn
npx.cmd expo start --clear
```

Quét QR bằng Expo Go tương thích SDK 58, hoặc `npm.cmd run web` để chạy Chrome. Các lệnh dùng `.cmd` để tránh lỗi PowerShell chặn `npm.ps1`; không cần sửa execution policy.

## 5. API và quy tắc

| Method | Path | Input / kết quả |
|---|---|---|
| POST | `/auth/register` | `display_name`, `email`, `password`; 201: hồ sơ và phiên |
| POST | `/auth/login` | `email`, `password`; 200: hồ sơ và phiên |
| POST | `/auth/refresh` | Native gửi `refresh_token`; web gửi `{}` và cookie; 200: phiên mới |
| POST | `/auth/logout` | Cùng cách truyền refresh token; 204 sau thu hồi |
| GET | `/auth/me` | Bearer access token; 200: hồ sơ của chính người dùng |

Tên hiển thị sau trim không được trống, tối đa 100 ký tự. Email hợp lệ, tối đa 320 ký tự, chuẩn hóa chữ thường. Mật khẩu đăng ký 8–128 ký tự; không tự trim mật khẩu. Các trường lạ như `role` bị từ chối, client không được tự chọn quyền admin.

Response phiên có `access_token`, `token_type`, `expires_in`, `refresh_token`, `user`. Trên web `refresh_token` trong JSON là null vì token thực nằm trong cookie HttpOnly. Các response chứa token/hồ sơ có `Cache-Control: no-store`. Không ghi token vào log.

401: email/mật khẩu sai, token hết hạn/sai hoặc tài khoản không hoạt động. 409: email trùng. 422: dữ liệu không hợp lệ. 403: browser Origin không được phép hoặc dùng cookie mà thiếu Origin được tin cậy. 503: database/cấu hình chưa sẵn sàng. Lỗi validation không echo mật khẩu/token đầu vào.

Native truyền refresh token trong JSON nên không cần Origin. Với cookie, backend chỉ nhận Origin trong allowlist, tránh xử lý cookie của nguồn không tin cậy. Cookie refresh bị thu hồi/hết hạn sẽ được xóa trong response 401.

## 6. Kịch bản kiểm tra

1. Đăng ký email mới → vào trang chủ. Kiểm tra `users` trong Neon: có UUID, email chuẩn hóa, `password_hash` bắt đầu `$argon2id$`, role student; không có cột plaintext password.
2. Đăng ký lại email, kể cả viết hoa → 409. Thử email sai, tên trống, mật khẩu dưới 8 ký tự → lỗi validation.
3. Đăng nhập sai mật khẩu/email không tồn tại → cùng thông báo chung; đăng nhập đúng → vào trang chủ.
4. Mở `/auth/me` không có Bearer hoặc JWT sai/hết hạn → 401. Không thể gọi môn học/tài liệu khi chưa đăng nhập.
5. Refresh → nhận token mới; dùng lại token cũ → 401. Logout → refresh token bị thu hồi, không gia hạn được nữa.
6. Reload web → cookie khôi phục phiên. Native: đóng/mở lại app → SecureStore cấp refresh token để khôi phục; cần kiểm tra riêng trên thiết bị thật.
7. Tắt mạng khi đăng nhập → báo lỗi, dừng loading, không chuyển trang. Tắt mạng khi đăng xuất → báo lỗi, giữ phiên để thử lại; bật mạng và đăng xuất → về login.
8. Sau logout, truy cập URL màn hình bảo vệ → trở lại login.

## 7. Kiểm thử tự động

```powershell
cd D:\DACN2\backend
.\.venv\Scripts\python.exe -m pytest -q -W error
```

Test mặc định không chạy phần cần Neon. Để kiểm tra DB thật mà không giữ dữ liệu test:

```powershell
$env:STUDYAI_RUN_NEON_AUTH='1'
.\.venv\Scripts\python.exe -m pytest -q -W error
Remove-Item Env:STUDYAI_RUN_NEON_AUTH
```

Các test Neon dùng transaction bên ngoài, commit của service ở savepoint và rollback toàn bộ khi xong. Không tạo/xóa bảng, không reset hoặc downgrade.

```powershell
cd D:\DACN2\mobile-rn
npm.cmd run lint
npx.cmd tsc --noEmit
$env:EXPO_PUBLIC_WEB_API_URL='http://127.0.0.1:18000'
npx.cmd expo export --platform web --output-dir dist-phase5-e2e
node scripts/browser-library-test.mjs --auth-check
Remove-Item Env:EXPO_PUBLIC_WEB_API_URL
```

Chrome test sử dụng profile riêng trên ổ D và server test loopback, Neon thật trong transaction rollback, kiểm tra cả lỗi mạng và điều hướng. Không thay server hoặc TTL thật; TTL 3 giây chỉ dùng trong test. Không coi kết quả Chrome là đã kiểm chứng SecureStore trên Android/iOS.

Tham chiếu chính thức: [Expo SecureStore SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/), [Expo Router authentication](https://docs.expo.dev/router/advanced/authentication/), [Argon2 password hashing](https://argon2-cffi.readthedocs.io/en/stable/howto.html).
