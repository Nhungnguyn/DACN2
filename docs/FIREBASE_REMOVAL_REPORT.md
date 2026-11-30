# Báo cáo dọn Firebase khỏi project nguồn

Ngày: 27/11/2026.

## Sao lưu

Đã tạo checkpoint trước chỉnh sửa tại:

`D:\DACN2\backups\pre-firebase-removal-20261127-004328`

Checkpoint giữ mobile, backend, docs và patch thay đổi Git. Không sao chép Flutter SDK, venv, build hoặc cache.

## File đã thay đổi

- `.vscode/launch.json`: bỏ cấu hình chạy entrypoint Firebase.
- `mobile/pubspec.yaml`: bỏ firebase_core, firebase_auth và cloud_firestore.
- `mobile/pubspec.lock`: tái tạo sau khi chạy `flutter pub get`.
- `mobile/macos/Flutter/GeneratedPluginRegistrant.swift`: đã tái tạo không còn plugin Firebase.
- `mobile/windows/flutter/generated_plugins.cmake`: đã tái tạo không còn plugin Firebase.
- `mobile/windows/flutter/generated_plugin_registrant.cc`: đã tái tạo không còn plugin Firebase.
- `backend/requirements.txt`: bỏ firebase-admin.
- `backend/requirements-lock.txt`: tái tạo sau khi gỡ package Firebase.
- `backend/app/api/router.py`: bỏ auth Firebase router.
- `backend/app/main.py`: đổi mô tả backend sang PostgreSQL/RAG.
- `backend/app/api/health.py`: đổi mô tả health.
- `.gitignore`: bỏ pattern service-account Firebase.
- README và tài liệu demo/backend: cập nhật mô tả kiến trúc mới.

## File Firebase đã xóa khỏi source

- `mobile/lib/main_firebase.dart`
- `mobile/lib/firebase/*`
- `backend/app/api/auth.py`
- `backend/app/core/firebase.py`
- `backend/app/schemas/auth.py`
- `backend/tests/test_auth.py`
- `firebase/firestore.rules`
- `docs/FIREBASE_PHASE_3_SETUP.md`
- `docs/PHASE_3_REPORT.md`

Không xóa hoặc thay đổi Firebase Project/dữ liệu remote ngoài workspace.

## Kiểm tra

- `flutter analyze --no-pub`: không có issue.
- `flutter test --no-pub`: 15 test passed.
- `python -m pip check`: không có dependency lỗi.
- `pytest -q -W error`: 2 test passed.
- `npx tsc --noEmit`: passed.
- `npx expo export --platform web --output-dir dist`: passed.
- Rà package/import:
  - Không còn `firebase_core`
  - Không còn `firebase_auth`
  - Không còn `cloud_firestore`
  - Không còn `firebase-admin`
  - Không còn `FirebaseOptions`, `FirebaseAuth`, `FirebaseFirestore`
  - Không còn `GOOGLE_APPLICATION_CREDENTIALS`

## Giữ nguyên

- `flutter/` và Flutter SDK.
- `mobile/` Flutter demo hiện có.
- `mobile-rn/` React Native Expo.
- `backend/` FastAPI và endpoint health.
- `backups/` và source không liên quan Firebase.
