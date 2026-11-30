# Thiết kế PostgreSQL và pgvector

Thiết kế gồm 10 bảng nghiệp vụ: `users`, `refresh_tokens`, `subjects`,
`documents`, `document_chunks`, `conversations`, `messages`, `quizzes`,
`quiz_questions` và `quiz_results`.

## Yêu cầu database

- PostgreSQL hỗ trợ UUID.
- Extension `citext` được tạo trước khi dùng kiểu `CITEXT`.
- Extension `vector` được tạo trước khi dùng kiểu `vector`.
- Prisma hoặc SQLAlchemy tương thích migration.
- Password chỉ lưu dạng hash; không lưu plain password.
- API key AI không lưu trong mobile app.

## Các bảng đề xuất

### users

```text
id UUID primary key
email CITEXT not null unique
password_hash text not null
display_name varchar(100) not null
role varchar(20) not null default 'student'
is_active boolean not null default true
created_at timestamptz
updated_at timestamptz
```

### refresh_tokens

```text
id UUID primary key
user_id UUID references users(id) on delete cascade
token_hash text not null unique
expires_at timestamptz
revoked_at timestamptz
created_at timestamptz
```

Chỉ lưu hash của refresh token; không lưu token gốc dạng plaintext.

### subjects

```text
id UUID primary key
user_id UUID references users(id) on delete cascade
name varchar(120)
description text
color varchar(32)
created_at timestamptz
updated_at timestamptz
unique(user_id, name)
```

### documents

```text
id UUID primary key
subject_id UUID references subjects(id) on delete restrict
user_id UUID references users(id) on delete cascade
title varchar(255)
storage_path text
mime_type varchar(100)
size_bytes bigint
page_count integer
status varchar(30)
processing_error text
created_at timestamptz
updated_at timestamptz
```

### document_chunks

```text
id UUID primary key
document_id UUID references documents(id) on delete cascade
user_id UUID references users(id) on delete cascade
chunk_index integer
text text
page_start integer
page_end integer
embedding vector
created_at timestamptz
unique(document_id, chunk_index)
```

Kích thước vector phụ thuộc nhà cung cấp embedding. Migration ban đầu dùng kiểu `vector` không chỉ định dimension; cột có thể để NULL cho đến khi tích hợp embeddings. Trước khi lưu/chỉ mục embeddings, cần chọn model và thống nhất dimension cho toàn bộ chunk. Không tạo HNSW/IVFFlat index trước quyết định đó.

### conversations

```text
id UUID primary key
user_id UUID references users(id) on delete cascade
document_id UUID references documents(id) on delete cascade
title varchar(255)
created_at timestamptz
updated_at timestamptz
```

### messages

```text
id UUID primary key
conversation_id UUID references conversations(id) on delete cascade
role varchar(20)
content text
cited_chunk_ids UUID[]
created_at timestamptz
```

### quizzes

```text
id UUID primary key
document_id UUID references documents(id) on delete cascade
user_id UUID references users(id) on delete cascade
title varchar(255)
question_count integer
created_at timestamptz
```

### quiz_questions

```text
id UUID primary key
quiz_id UUID references quizzes(id) on delete cascade
prompt text
options jsonb
correct_index integer
explanation text
source_page integer
```

### quiz_results

```text
id UUID primary key
quiz_id UUID references quizzes(id) on delete cascade
user_id UUID references users(id) on delete cascade
answers jsonb
score integer
total integer
completed_at timestamptz
```

## Index đề xuất

- `users(email)`.
- `subjects(user_id)`.
- `documents(user_id, subject_id)`.
- `document_chunks(document_id)`.
- Vector index:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE INDEX document_chunks_embedding_cosine_idx
ON document_chunks
USING hnsw (embedding vector_cosine_ops);
```

HNSW phù hợp truy vấn vector mẫu. Index chính xác hơn cần benchmark theo kích thước dữ liệu. Dùng migration riêng và không tạo vector index trước khi cột có dữ liệu/production configuration.

## Luồng RAG

1. Người dùng upload PDF.
2. Backend kiểm tra JWT, quyền sở hữu và loại/mức file.
3. `pypdf` trích xuất văn bản từng trang.
4. Backend chia đoạn theo kích thước tớn 800-1200 ký tự và overlap 100-200 ký tự.
5. Gọi embedding API trong backend, lưu text + embedding + page range.
6. Khi hỏi:
   - nhúng câu hỏi;
   - truy vấn chunk cùng `document_id`, lọc `user_id`;
   - lấy top-k chunk bằng cosine similarity;
   - đưa chunk và số trang vào prompt;
   - yêu cầu LLM dẫn nguồn và nói rõ nếu không đủ dữ liệu.
7. Không cho câu trả lời truyền sang API AI mà không có context.
8. Ghi hội thoại và source IDs.

## Quy tắc bảo mật

- JWT access token ngắn hạn.
- Refresh token lưu dưới dạng hash.
- Mật khẩu hash Argon2 hoặc bcrypt.
- Repository luôn lọc `user_id`.
- Không tin `user_id` gửi từ mobile; lấy từ principal đã xác thực.
- Object storage private hoặc hạn bằng signed URL có thời hạn.
- Rate limit và giới hạn kích thước PDF ở API.
