# Kiến trúc hệ thống

```mermaid
flowchart LR
    Student[Sinh viên] --> Mobile[Flutter: Chrome / Android]
    Mobile -. Giai đoạn 3 .-> Auth[Firebase Authentication]
    Mobile -. Giai đoạn 3-4 .-> Data[Firestore / Storage]
    Mobile -. ID token: các giai đoạn sau .-> API[FastAPI]
    API --> Health[GET /health: đã triển khai]
    API -. Xác minh token và quyền sở hữu .-> Auth
    API -. Đọc tài liệu và dữ liệu .-> Data
    API -. Giai đoạn 5 .-> PDF[Trích xuất / chia đoạn PDF]
    PDF -. Giai đoạn 6-8 .-> AI[API AI: tóm tắt / hỏi đáp / quiz]
```

Đường nét đứt là phần dự kiến, chưa tích hợp. Giai đoạn 1 chỉ có Flutter độc lập và FastAPI `/health`. Khóa AI chỉ nằm ở backend; dữ liệu cá nhân phải được cách ly theo Firebase UID. Không gửi file người dùng cho nhà cung cấp AI trước khi xác định chính sách và hạn mức.
