# Kế hoạch chuyển sang React Native + PostgreSQL

Ngày tạo: 27/11/2026.

## Trạng thái môi trường ban đầu

- Flutter SDK được giữ nguyên tại `flutter/`.
- Project Flutter cũ được giữ nguyên tại `mobile/`.
- Project Expo mới nằm tại `mobile-rn/` và riêng biệt với project Flutter.
- FastAPI hiện có nằm tại `backend/`; app factory và `/health` có thể tái cấu trúc/reuse.
- Firebase không thuộc kiến trúc mới.
- PostgreSQL/psql và Docker chưa được phát hiện trên PATH trong máy hiện tại.
- Node hiện tại là v25.9.0. Expo 58 báo engine packages mong đợi Node 22/24/26 hoặc mới hơn 27; do đó cần dùng Node LTS phù hợp trước khi coi môi trường chạy ổn định.

## Sao lưu đã tạo

Bản sao source tạo trước thay đổi:

```text
D:\DACN2\backups\20261127-003607\
  mobile\
  backend\
  docs\
  diagrams\
  README.md
  .gitignore
  tracked-source.patch
  git-refs.bundle
```

Bản sao loại cache/build/venv/Flutter SDK để giữ kích thước hợp lý.

## Cấu trúc mục tiêu đề xuất

```text
D:\DACN2\
  mobile-rn/
    src/
      app/
      features/
      components/
      services/
      models/
      hooks/
      navigation/
  backend/
    app/
      api/
      core/
      models/
      schemas/
      repositories/
      services/
      migrations/
    tests/
  docs/
  diagrams/
```

## Thành phần backend có thể tái sử dụng

- `app/main.py`: app factory FastAPI có thể giữ pattern và đổi mô tả.
- `app/api/router.py`: tổng hợp routers.
- `app/api/health.py` và `app/schemas/health.py`: giữ hợp đồng health sau đó bổ sung DB health nếu cần.
- `app/core/config.py`: giữ mô hình cấu hình, thay Firebase bằng cấu hình PostgreSQL/JWT/AI.
- `tests/test_health.py`, `scripts/smoke_health.py`: giữ style test và smoke HTTP.
- `.venv`, pytest config và FastAPI/Uvicorn dependency: tái sử dụng sau khi refactor requirements.

Không tái sử dụng module Firebase, endpoint auth Firebase hoặc Firestore rules. Chúng không thuộc kiến trúc mới và không được import bởi backend PostgreSQL sau khi chuyển.

## Giai đoạn triển khai

1. Xác nhận Node LTS, PostgreSQL/pgvector và sửa cấu hình backend.
2. Tạo database schema, migration và repository data access.
3. Thêm đăng ký/đăng nhập JWT; lưu mật khẩu bằng Argon2/bcrypt.
4. Tạo model React Navigation, state loading/error/empty.
5. Quản lý môn học và tài liệu.
6. Upload PDF, lưu file bền vững, chạy pypdf trích xuất.
7. Thêm chunking, embeddings và pgvector retrieval.
8. Tích hợp LLM API cho summary/chat/quiz.
9. Lưu lịch sử chat và kết quả quiz.
10. Test tích hợp, bảo mật, demo và tài liệu bảo vệ.

## Bước hiện tại

Đã hoàn thành bước khởi tạo Expo và kiểm tra TypeScript.

Chưa triển khai authentication, PostgreSQL, pgvector, PDF, AI hoặc API client.
