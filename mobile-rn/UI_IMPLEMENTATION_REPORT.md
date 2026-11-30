# Giao diện React Native - Giai đoạn giao diện

Ngày: 27/11/2026.

## Entry point và routing

Project đang dùng Expo Router.

- `package.json` đặt `main` là `expo-router/entry`.
- Route nằm trong `src/app/`.
- `src/app/_layout.tsx` là root layout.
- `src/app/index.tsx` là màn hình đăng nhập.
- `src/app/register.tsx` là màn hình đăng ký.
- `src/app/(tabs)/` là navigation tab Trang chủ, Môn học và Tài liệu.
- `App.tsx` và `index.tsx` cũ không còn là entrypoint chính.

## Màn hình đã tạo

- Splash: chưa tách; màn đăng nhập là điểm vào demo.
- Đăng nhập: email, mật khẩu, validation, loading và chuyển sang tabs.
- Đăng ký: tên, email, mật khẩu, validation và loading.
- Trang chủ: hero, số liệu mẫu, tài liệu gần đây.
- Môn học: tìm kiếm và danh sách môn mẫu.
- Tài liệu: tìm kiếm và danh sách tài liệu mẫu.

## Thành phần dùng chung

- `src/components/AppTextField.tsx`
- `src/components/PrimaryButton.tsx`
- `src/components/ScreenHeader.tsx`
- `src/theme.ts`
- `src/data/sample.ts`

Các dữ liệu môn học/tài liệu đều nằm trong source mẫu, không gọi Firebase, PostgreSQL hoặc AI.

## Kiểm tra

- `npx expo lint`: không có lint finding.
- `npx tsc --noEmit`: không có TypeScript error.
- `npx expo export --platform web --output-dir dist`: xuất Web thành công.

## Cách chạy

```powershell
cd D:\DACN2\mobile-rn
npm run web
```

Hoặc Expo CLI:

```powershell
npx expo start
```

Nhấn `w` để mở Web, `a` cho Android khi emulator/device có sẵn.

Trong Expo Go, quét mã QR trong terminal sau khi chạy `npx expo start`.
