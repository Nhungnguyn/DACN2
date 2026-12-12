# Gemini DEMO trên StudyAI

## Phạm vi cần duyệt

Đề xuất dùng [PDF Atlas giả lập ba trang](.test-artifacts/gemini-demo-synthetic-atlas.pdf) chứa 24 dữ kiện hư cấu. Mã phòng `MAPLE-417` nằm ở trang 2. Dùng một tài khoản TEST và một bản upload mới của fixture để có đủ dữ kiện kiểm thử Quiz 15 câu. Hash SHA-256 của fixture đã tạo là `cef9fdad04e98c61493e6390a63963d3ffc18d36ba38a6dc52c4f5e78b3bd3d1`.

| Thao tác | Dữ liệu gửi tới Gemini | Kế hoạch kiểm thử trên Atlas |
|---|---|---|
| Embedding tài liệu | Các chunks văn bản trích từ PDF đã duyệt, theo batch tối đa 4 chunks. | Tối đa 1 request với fixture 3 trang. |
| Chat | Câu hỏi mới để tạo query embedding. Chat nhận câu hỏi đó, tối đa 6 đoạn truy xuất, tiêu đề, ID chunk và số trang. | 2 câu hỏi, tối đa 2 embedding và 2 generation. Đối chiếu mã phòng và trang nguồn. |
| Tóm tắt | Văn bản, ID chunk và số trang trong phạm vi. Nhiều batch có thể gửi tiếp các ghi chú trung gian phục vụ reduce. | Toàn bộ fixture và riêng trang 2, dự kiến 2 generation. |
| Quiz | Số câu yêu cầu, các đoạn trong phạm vi cùng ID và số trang. PDF dài có thể lấy mẫu. | Mỗi cỡ 5, 10, 15 gọi 1 generation. Kiểm số câu, bốn lựa chọn khác nhau, đáp án đúng, nguồn. |

Đợt kiểm thử dự kiến tối đa **7 generation và 3 embedding**. Hard cap của phiên phê duyệt là **30 generation và 40 embedding**. Số gọi được tính ngay trước khi gửi HTTP, kể cả lần lỗi hoặc timeout. Có thể lưu nhiều lượt trong một hội thoại. Chế độ demo chỉ gửi câu hỏi hiện tại, giữ lịch sử cũ ở StudyAI. File PDF gốc, thông tin xác thực StudyAI và dữ liệu từ PDF khác không nằm trong nội dung request.

Tài liệu “Báo cáo ĐACN 1” trên TEST có file, 59 trang và 102 chunks khớp khi trích lại. Chưa có embedding. Tài liệu đó cần một quyết định phê duyệt riêng vì việc lập chỉ mục sẽ gửi văn bản trích ra từ toàn bộ tài liệu. PDF ORCHID-824 cũ có 2 vector xác minh được manifest Gemini, nhưng phạm vi demo đề xuất dùng Atlas để kiểm Quiz 15 câu.

## Hạn mức và kiểm soát

- Content generation qua `gemini-3.5-flash-lite` và Embedding qua `gemini-embedding-001` ở 768 chiều. Google công bố tên model, còn quota áp dụng theo project và tier. [Model và giá Gemini](https://ai.google.dev/gemini-api/docs/pricing/), [Rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).
- Hạn mức cục bộ là 10 generation và 15 embedding trong cửa sổ 60 giây. Tối đa 65.536 và 16.384 byte JSON mỗi request tương ứng. Cộng dồn theo phút là 196.608 và 24.576 byte. Đây là giới hạn kích thước payload, còn giới hạn đầu ra là `maxOutputTokens=8192` theo cấu hình SDK. Các giới hạn byte không phải số token Google đo được.
- Ledger SQLite lưu atomically, gắn với TEST database, tài khoản, PDF, hai fingerprint, approval ID, model và bộ giới hạn. Ledger demo riêng `backend/.test-artifacts/manual-backend/gemini-demo-v1.sqlite3`. Từ chối ghi đè ledger đã tồn tại hoặc tự tạo ledger lúc restart.
- SDK và HTTP transport chỉ thử một lần, chặn redirect, async và host/model ngoài allowlist. Lỗi nhà cung cấp hoặc mạng đánh dấu dừng ledger. Hết hạn mức cục bộ trả `429`. Yêu cầu trùng đã đặt chỗ bị chặn trong 180 giây. Tóm tắt yêu cầu checkpoint để tránh xử lý batch kế tiếp khi gửi lại một checkpoint cũ. Dữ liệu ledger gồm số lượt, timestamp, kích thước và hash thao tác.
- Launcher yêu cầu `GEMINI_DEMO_API_KEY` trong môi trường tiến trình hoặc `.env.test`, khác key cấu hình trong `.env`. Key có mặt không chứng minh Google chấp nhận key hoặc cấp đúng quota. Kiểm tra xác thực Gemini thật được thực hiện sau khi duyệt.

## Chuẩn bị và chạy sau khi được duyệt

Sau khi upload PDF vào TEST, chạy kiểm tra chỉ đọc trong thư mục `backend`. Lấy UUID của tài khoản và PDF từ phiên TEST được chọn. Lệnh trả trạng thái file/chunks/embedding và hai fingerprint, đồng thời không tạo ledger hoặc gọi Google.

```powershell
.\.venv\Scripts\python.exe scripts/check_test_database.py
.\.venv\Scripts\python.exe scripts/run_gemini_demo.py --inspect --owner <TEST_USER_UUID> --document <TEST_PDF_UUID>
```

Sau khi duyệt phạm vi và có key demo, khởi động launcher với hai fingerprint từ inspect, chẳng hạn từ terminal PowerShell đã đặt các biến cho tài khoản, PDF, hash và mã phê duyệt. Lần đầu thêm `--initialize-approved-ledger`. Khi khởi động lại cùng phạm vi, bỏ cờ này.

```powershell
.\.venv\Scripts\python.exe scripts/run_gemini_demo.py `
  --owner $demoOwnerId --document $demoDocumentId `
  --pdf-sha256 $demoPdfHash --chunks-sha256 $demoChunksHash `
  --approval-id $demoApprovalId --initialize-approved-ledger `
  --host 0.0.0.0 --port 18000 --seconds 1800
```

Nếu dùng `npm run start:test -- --host <IPv4 LAN>` thì giữ backend port 18000. Khi chỉ dùng Chrome trên máy dev, có thể bind backend `127.0.0.1` và đặt `EXPO_PUBLIC_WEB_API_URL=http://127.0.0.1:18000` trong tiến trình Expo. Đăng nhập tài khoản TEST đã duyệt, chọn **Theo tài liệu**, kiểm tra `GET /chat/status` và `GET /test/gemini-demo/status`. Chỉ tạo embedding hoặc gọi generation theo phạm vi đã duyệt. Nếu lỗi quota hoặc provider làm dừng ledger, đọc lại trạng thái và kiểm tra AI Studio trước khi tiếp tục đánh giá. Fixture RAG và ledger cũ không tham gia phiên này.

## Báo cáo ĐACN 1

Thêm `--report-dacn1` cả khi chạy `--inspect` và khi khởi động. Launcher đối chiếu tiêu đề, owner, PDF và chunks, rồi dùng ledger riêng `backend/.test-artifacts/manual-backend/gemini-demo-report-dacn1-v1.sqlite3`. Giới hạn của lượt phê duyệt là **34 HTTP embedding và 30 HTTP generation**. Từ đầu, 102 chunks cần 26 batch, mỗi batch tối đa bốn chunks. Còn tối đa 8 embedding cho câu hỏi nếu mỗi batch thành công. Một bản tóm tắt toàn tài liệu cần tối đa 9 generation và ba bài Quiz 5/10/15 dự kiến 3 generation. Hạn mức theo phút giữ nguyên 15 embedding và 10 generation kèm giới hạn tổng byte. Backend chờ hạn mức cục bộ trước khi gửi batch tiếp theo. Khi Google trả lỗi quota, ledger chuyển sang dừng.

Chỉ thêm `--initialize-approved-ledger` lần đầu sau khi được duyệt ngân sách và đã đặt key riêng. Dùng đúng tài khoản TEST sở hữu báo cáo, chọn **AI Chat → Đổi → Theo tài liệu → Báo cáo ĐACN 1**. Bấm **Chuẩn bị PDF cho AI** một lần. Backend xử lý từng batch và giao diện hiển thị số đoạn đã lưu. Nếu tải lại trang khi job còn chạy, bấm lại để xem tiến độ của job đang có. Khi phiên hết hạn, tiến độ được lưu và có thể tiếp tục ở phiên hợp lệ. Chờ `102/102` trước khi gửi. Dùng nút **Tóm tắt bằng AI** và **Tạo Quiz bằng AI** trong chi tiết cùng PDF. Khi chuyển sang iPhone, giữ cùng hostname LAN, Backend TEST và tài khoản để dùng lại các embedding đã lưu.

## Chế độ nhiều PDF trên Neon TEST

`run_gemini_multi.py` dùng cùng API và storage TEST. Một backend phục vụ nhiều PDF từ các tài khoản sở hữu hợp lệ. Mỗi tài liệu được duyệt bằng UUID owner, UUID tài liệu, SHA-256 của PDF gốc và fingerprint của chunks. Launcher kiểm tra file, trạng thái READY, nội dung trích xuất, model và manifest của các embedding đang có. PDF thiếu file cần được tải lại từ bản gốc. Vector khác model không được trộn vào chỉ mục.

Ledger riêng `gemini-multi-test-v1.sqlite3` có trần **120 embedding / 80 generation toàn chế độ**, **80 embedding / 50 generation mỗi tài khoản** và mức riêng do người dùng phê duyệt cho từng PDF. Các mức tổng và tài khoản là trần kỹ thuật, không cấp quyền gửi tài liệu. Mỗi lượt được ghi transaction SQLite trước khi gọi Gemini, đồng thời trừ cả ba mức. Không dùng lại ledger Atlas hoặc Báo cáo ĐACN 1. Cùng PDF không thể được ghi đè phê duyệt để cấp thêm lượt. Hạn mức theo phút và kích thước request được chia sẻ toàn backend. Gemini trả lỗi quota thì backend dừng gọi, giữ tiến độ đã commit.

Trong `D:\DACN2\backend`, kiểm tra PDF và lập dự toán mà không gọi Gemini:

```powershell
.\.venv\Scripts\python.exe scripts/run_gemini_multi.py inspect --owner $ownerId --document $documentId
```

Trước khi duyệt, báo đúng PDF, phạm vi trang và các phần dữ liệu gửi đi. Lập chỉ mục gửi text từng chunk tới embedding. Chat gửi câu hỏi để lấy query embedding rồi gửi câu hỏi cùng những đoạn truy xuất, tên PDF, ID chunk và số trang tới model tạo nội dung. Tóm tắt gửi text theo phạm vi và ghi chú trung gian khi cần. Quiz gửi phạm vi text được chọn và số câu. Dự toán lấy `missing_embedding_calls` từ inspect, cộng một embedding và tối đa một generation mỗi câu Chat, cộng số batch tóm tắt và một generation cho mỗi bộ Quiz.

Sau khi người dùng phê duyệt ngân sách của PDF, dùng các giá trị từ `inspect`:

```powershell
.\.venv\Scripts\python.exe scripts/run_gemini_multi.py approve --owner $ownerId --document $documentId `
  --pdf-sha256 $pdfHash --chunks-sha256 $chunksHash --approval-id $approvalId `
  --embedding $embeddingLimit --generation $generationLimit
```

Thêm `--initialize-ledger` chỉ ở lượt phê duyệt đầu tiên. Sau đó backend đang chạy sẽ thấy các phê duyệt mới từ ledger mà không cần khởi động lại. Khi cần chuyển từ backend một PDF, dừng đúng tiến trình đang chiếm cổng trước khi chạy launcher nhiều PDF:

```powershell
.\.venv\Scripts\python.exe scripts/run_gemini_multi.py serve --host 0.0.0.0 --port 18000 --seconds 1800
```

Có thể thêm `--initialize-ledger` vào `serve` khi cần mở backend để upload trước. Tùy chọn này chỉ tạo ledger rỗng. Mọi PDF vẫn cần lệnh `approve` trước khi được gửi đến Gemini.

Trong `D:\DACN2\mobile-rn`, dùng `npm run start:test -- --host <IPv4-LAN>` để Chrome và iPhone cùng trỏ tới API TEST port 18000. Trên Chrome, đăng nhập đúng tài khoản và tải hai PDF giả lập. Sau khi cả hai được duyệt, chọn lần lượt từng PDF trong Chat. Quan sát PDF thứ hai giữ tiến độ độc lập khi đổi về PDF thứ nhất. Hỏi cùng một câu về mã phòng, kiểm tra đáp án và trang nguồn của từng PDF, rồi mở lại hai hội thoại từ Lịch sử. Trên iPhone, mở cùng phiên Expo Go bằng QR, đăng nhập cùng tài khoản TEST, kiểm tra lại hai nguồn và mở trang trích dẫn. Thử Tóm tắt và Quiz trên chi tiết PDF, đối chiếu lượt còn lại qua `/test/gemini-demo/status`.

Hai fixture cục bộ [Alpha](.test-artifacts/gemini-multi-fixtures/Alpha.pdf) và [Beta](.test-artifacts/gemini-multi-fixtures/Beta.pdf) có hai trang và hai chunks mỗi file. Nội dung chỉ gồm dữ kiện giả lập về địa điểm, giờ mở cửa, quy trình và mã phòng. Mã `ALPHA-123` và `BETA-456` nằm ở trang 1 của từng PDF. Đề xuất cho một lần Chat, một tóm tắt toàn PDF và ba Quiz 5/10/15 là tối đa **2 embedding và 5 generation mỗi PDF**, tức **4 embedding và 10 generation** cho hai PDF. Kiểm thử với Gemini thật cần phê duyệt riêng trước khi nạp hai scope này.
