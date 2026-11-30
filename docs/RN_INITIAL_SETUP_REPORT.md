# Báo cáo khởi tạo React Native

Ngày: 27/11/2026.

## Đã thực hiện

- Sao lưu source và Git refs trước thay đổi.
- Khởi tạo project Expo TypeScript tại `D:\DACN2\mobile-rn`.
- Giữ nguyên `flutter/` và `mobile/`.
- Không xóa Firebase project/dữ liệu remote.
- Không tạo Firebase config mới trong project React Native.
- Chạy `npx tsc --noEmit`: TypeScript project template không có lỗi.
- Cài `react-dom` và `react-native-web` bằng `npx expo install`.
- Chạy `npx expo export --platform web --output-dir dist`: export Web thành công vào `mobile-rn/dist`.
- Rà backend FastAPI: app factory, router, health, test và smoke script có thể tái sử dụng cấu trúc.
- Tạo kế hoạch migration và đề xuất PostgreSQL/pgvector.

## File đã tạo

- `mobile-rn/package.json`
- `mobile-rn/package-lock.json`
- `mobile-rn/app.json`
- `mobile-rn/App.tsx`
- `mobile-rn/index.ts`
- `mobile-rn/tsconfig.json`
- `mobile-rn/.gitignore`
- `docs/MIGRATION_PLAN.md`
- `docs/POSTGRESQL_PGVECTOR_DESIGN.md`
- `docs/RN_INITIAL_SETUP_REPORT.md`

## Lệnh đã chạy

```powershell
npx --yes create-expo-app@latest mobile-rn --template blank-typescript --yes
cd D:\DACN2\mobile-rn
npx tsc --noEmit
npm run web
```

## Cảnh báo môi trường

- Node 25.9.0 đang dùng trong shell. Các package Expo SDK 58 báo engine yêu cầu Node 22/24/26 hoặc 27+, nên dùng Node 24 LTS hoặc Node 26 LTS khi chạy môi trường ổn định.
- `npx create-expo-app` gặp cảnh báo engine nhưng cài dependencies và tạo project thành công.
- Môi trường không phát hiện `psql` hoặc Docker trên PATH.
- `npm install` báo 3 moderate severity trong audit. Chưa chạy `npm audit fix --force` vì có thể thay đổi major dependency.

## Cách kiểm tra

```powershell
cd D:\DACN2\mobile-rn
npx tsc --noEmit
npm run web
npm run android
```

`npm run android` cần Android emulator/device online. `npm run ios` cần macOS.

## Chưa làm

- Không thêm navigation/auth/data access.
- Không cài PostgreSQL/pgvector.
- Không thêm migration backend.
- Không thêm pypdf, JWT, embedding hoặc LLM.
- Không tạo dữ liệu giả hoặc kết quả test thực tế.
