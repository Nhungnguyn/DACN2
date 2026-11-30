# StudyAI — báo cáo cải thiện UI/UX

## Phạm vi

Chỉ chỉnh frontend trong `mobile-rn`. Giữ FastAPI, API contract, Authentication/JWT, quyền sở hữu, Gemini/RAG và database nguyên trạng. Không migration, không bật feature flag backend, không gọi Gemini thật, không ghi Neon, không commit/push. Không thêm dependency hoặc font tải từ mạng.

## Giao diện đã hoàn thiện

- **Trang chủ:** bỏ banner xanh đậm và khẩu hiệu lớn; dùng lời chào theo tên, hướng dẫn ngắn, CTA theo dữ liệu thật. Chưa có môn học thì hiển thị Tạo môn học → Tải PDF → Hỏi AI và mở form tạo môn ngay tại trang chủ. Có dữ liệu thì hiển thị số lượng từ overview, ba môn mới nhất theo API, ba PDF mới thêm và hai hội thoại gần đây. Không tạo thống kê thành tích hoặc tiến độ giả.
- **Môn học:** card có tên, mô tả và document_count từ API; hai cột khi đủ rộng, một cột trên điện thoại. Empty state có nút tạo đầu tiên. Tìm kiếm chỉ xuất hiện khi đã có môn học; phạm vi tìm kiếm là các trang đã tải. CRUD, phân trang và xác nhận xóa được giữ.
- **Tài liệu:** thêm PDF ngay tại tab Tài liệu qua dialog chọn môn và Expo DocumentPicker. Chưa có môn thì hướng dẫn chuyển sang Môn học. Hiển thị loading trong khi tải/kiểm tra, chỉ báo kết quả dựa trên status backend. Card có tên, môn khi đã tải được tên, kích thước, số trang và badge phân biệt uploaded/processing/ready/failed/unknown. Nếu tên môn ngoài trang môn đã tải thì không tự bịa tên.
- **Chi tiết môn/PDF:** ưu tiên tải PDF và hỏi AI, giảm typography, thêm trạng thái rõ ràng. PDF có nút mở Chat chọn sẵn đúng tài liệu. Giữ mở/chia sẻ/tải PDF, xử lý lại, tóm tắt, Quiz và xóa có xác nhận; đưa xóa PDF xuống cuối. Quay lại có fallback khi mở deep link trực tiếp.
- **AI Chat:** vùng chọn nguồn gọn ở đầu; lựa chọn môn/PDF và lịch sử đưa vào dialog. Ô soạn ở cuối, hội thoại có bong bóng và nguồn trang bấm mở được. Không có PDF thì hướng dẫn upload. AI tắt/thiếu cấu hình hoặc nguồn chưa chuẩn bị thì khóa nhập/gửi, không sinh câu trả lời giả. Tải metadata theo môn để biết chính xác các nguồn cần chuẩn bị; giữ nguyên API gửi hỏi và lập chỉ mục. Khi hội thoại cũ chưa có scope_label trong trang lịch sử đã tải, hiển thị nhãn chung thay vì tự suy đoán nguồn.
- **Ôn tập:** tab mới tập trung danh sách đề Quiz, làm bài, lịch sử kết quả và ôn câu sai từ API hiện có. Flashcard và Lộ trình chỉ có nút mở khi status backend báo enabled. Khi tắt, hiển thị “Tính năng đang được hoàn thiện” và “Đang phát triển”; không đưa message migration/schema/database từ API lên màn hình.
- **Điều hướng:** Trang chủ → Môn học → Tài liệu → AI Chat → Ôn tập. Giữ route cũ `/flashcards`, `/study` và toàn bộ route con. Expo Router SDK 58 chuyển hướng route khi dùng href=null; đã dùng tabBarButton=null cùng display:none để chỉ ẩn nút, giữ deep link. Tab Web giới hạn chiều rộng 960 px và căn giữa.
- **Design system:** xanh lá, nền sáng, viền nhẹ, card 16 px, tiêu đề 24 px/weight 600, nội dung dễ đọc tiếng Việt bằng font hệ thống. Icon bằng native View, không cần thư viện icon. Nút chính/phụ có phân cấp, trạng thái disabled/loading rõ; vùng bấm chính 48 px. Thành phần dùng chung áp dụng cho cả Quiz, Flashcard, lộ trình và auth hiện có.

Không tự động gọi AI khi mở màn hình. Chỉ thao tác chủ động của người dùng mới gửi hỏi hoặc yêu cầu chuẩn bị tài liệu. Tính khả dụng dịch vụ AI được xác định bằng status; badge “Đã chuẩn bị cho AI” chỉ mô tả tài liệu đã có embedding, không tuyên bố AI đang bật.

## File tạo mới

- `src/components/AppIcon.tsx`
- `src/features/library/presentation.ts`
- `src/features/library/components/UploadPdfDialog.tsx`
- `src/features/learning/ReviewHubScreen.tsx`
- `src/services/review.ts` — wrapper GET cho `/quizzes` và `/quiz-results` hiện có, không đổi backend.
- `src/app/(tabs)/review.tsx`
- `tests/presentation.test.mjs`
- `scripts/browser-ui-test.mjs`
- Báo cáo này.

## File chỉnh sửa

- `src/theme.ts`
- `src/components/PrimaryButton.tsx`, `ScreenHeader.tsx`
- `src/app/_layout.tsx`, `index.tsx`, `register.tsx`, `(tabs)/_layout.tsx`
- `src/features/library/components/LibraryUI.tsx`
- `src/features/library/screens/HomeScreen.tsx`, `SubjectsScreen.tsx`, `DocumentsScreen.tsx`, `SubjectDetailScreen.tsx`, `DocumentDetailScreen.tsx`
- `src/features/chat/ChatScreen.tsx`
- `src/features/flashcards/components.tsx`
- `src/features/study/components.tsx`
- `src/features/learning/SummaryScreen.tsx`, `QuizCreateScreen.tsx`
- `package.json` — chỉ thêm script test UI.
- `scripts/browser-library-test.mjs`, `browser-flashcard-test.mjs` — cập nhật selector theo nhãn UI mới; không làm yếu các kiểm tra quyền/dữ liệu.

Không sửa `AuthContext`, dịch vụ token/JWT, HTTP transport, API upload/CRUD/chat hiện có hoặc source backend. File .env và dependencies được giữ nguyên.

## Kiểm thử thực tế

| Kiểm tra | Kết quả |
|---|---|
| test:api | PASS: 5 |
| test:flashcards | PASS: 5 |
| test:study | PASS: 5 |
| test:learning | PASS: 5 |
| test:ui | PASS: 5 |
| Tổng frontend unit/client tests | **25 PASS** |
| TypeScript `npx.cmd tsc --noEmit` | PASS |
| Lint `npm.cmd run lint` | PASS |
| Chrome headless + bản Expo Web export + HTTP fixtures cục bộ | PASS |
| Hồi quy Flashcard bằng Chrome + HTTP fixtures | PASS: lật thẻ, bốn rating, giữ payload khi retry, hết thẻ đến hạn, feature gate |
| Expo export Web | PASS, 888 modules |
| Expo export Android | PASS, 1225 modules, Hermes bundle |
| Expo export iOS | PASS, 1231 modules, Hermes bundle |
| Expo Go trên Android/iPhone thật | **NOT TESTED** |
| UI mới + FastAPI/PostgreSQL test branch end-to-end | **NOT TESTED** trong lượt này |
| UI mới + Gemini thật/PDF thật | **NOT TESTED** trong lượt này |

Browser test chính thực sự thao tác đăng nhập qua HTTP fixture, năm tab đúng thứ tự, onboarding khi trống, tạo môn học, chọn file bằng DocumentPicker, upload multipart, mở chi tiết PDF và chọn sẵn nguồn Chat, khóa soạn khi AI tắt, mở soạn sau khi fixture trả đủ dữ liệu chuẩn bị, gửi hỏi, render câu trả lời và trang nguồn từ HTTP response, thông báo feature chưa sẵn sàng, loading, lỗi và thử lại. Đã kiểm tra không tràn ngang ở 320/390/1440 px; đã xem ảnh màn hình desktop/mobile. Chưa kiểm thử trình xem/chia sẻ PDF thật trong lượt này.

Đã mở trực tiếp và kiểm tra gate bằng browser cho 10 deep link: `/flashcards`, `/flashcards/review`, `/flashcards/history`, `/flashcards/weaknesses`, `/flashcards/decks/{id}`, `/study`, `/study/new`, `/study/plans/{id}`, `/study/edit/{id}`, `/study/tasks/{id}`. Route cũ còn nguyên, thêm route Ôn tập; TypeScript và export xác minh import toàn bộ router. Không tuyên bố mọi thao tác ở mọi route đã được E2E test.

**Các dữ liệu xuất hiện trong ảnh/test là HTTP fixture chỉ dành cho test**, nằm trong script kiểm thử và không được import vào ứng dụng. Không phải kết quả Gemini hoặc dữ liệu Neon. Test không xác minh xử lý PDF trên backend, bảo mật JWT thật, chất lượng RAG hoặc khả năng chạy trên điện thoại. Browser được kiểm tra không gửi request ứng dụng ra ngoài localhost.

Ảnh và kết quả browser PASS:

- `.expo/ui-review/230742c2-9dd9-4865-adea-03e75f0099aa/result.json`
- Cùng thư mục có ảnh home-empty-desktop/mobile, home-data-desktop, upload-mobile, chat-empty-mobile, chat-ai-off-mobile, chat-ready-desktop/mobile, review-desktop, subjects-error/loading-desktop và subjects-small-mobile.
- Test Flashcard cũ lưu ảnh tại `../backend/.test-artifacts/flashcard-ui-501d3ddb-e85d-4b20-973a-d998103546e7`; đây là artifact test, không chỉnh source backend.

## Những phần còn phụ thuộc backend

- Flashcard/Lộ trình vẫn chờ quy trình triển khai backend/migration được chủ dự án duyệt; không tự bật trong lượt này. UI xử lý enabled=false thân thiện, vẫn hỗ trợ khi backend được bật hợp lệ sau này.
- AI tắt/thiếu cấu hình thì Chat, gợi ý Quiz và xử lý tóm tắt không hoạt động; giao diện thể hiện đúng trạng thái. Không gọi Gemini để kiểm chứng lại trong lượt UI.
- PDF ảnh scan chưa có OCR; UI hướng dẫn chọn PDF có text.
- Số liệu chỉ hiển thị từ dữ liệu API đã tải; tìm kiếm danh sách hiện là lọc các trang đã tải, có nút tải thêm. Không thêm API tìm kiếm hay trường thống kê giả.
- Cần thiết bị thật để kiểm tra bàn phím, safe area, DocumentPicker, chia sẻ PDF, touch và font scaling. Export Hermes thành công không phải APK/IPA hoặc chạy Expo Go thành công.

## Chạy xem giao diện

```powershell
cd D:\DACN2\mobile-rn
npx.cmd expo start --web --clear
```

Backend chạy theo cấu hình hiện có; `.env` frontend phải trỏ đúng API. Khi backend chưa kết nối, UI có error/retry; khi AI tắt, hiển thị AI chưa sẵn sàng. Không bật AI chỉ để xem layout.

Trên điện thoại cùng Wi-Fi, dùng EXPO_PUBLIC_API_URL trỏ IP LAN của máy tính (không dùng localhost của điện thoại), chạy `npx.cmd expo start --clear` và mở bằng Expo Go tương thích SDK dự án. Dùng database test riêng để kiểm tra thao tác tạo/xóa/upload; xem hướng dẫn test database đã có ở `../docs/TEST_DATABASE_SETUP.md`. Không chạy migration chỉ để xem UI.

Để chạy lại các kiểm tra frontend: `npm.cmd run test:api`, `test:flashcards`, `test:study`, `test:learning`, `test:ui`, sau đó `npx.cmd tsc --noEmit` và `npm.cmd run lint`.

Browser UI test không cần backend/database/key. Trên máy có Chrome và Node hỗ trợ WebSocket, export bản riêng rồi chạy:

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_WEB_API_URL='http://127.0.0.1:18111/api'
npx.cmd expo export --platform web --output-dir dist/ui-review
npm.cmd run test:ui:web
Remove-Item Env:EXPO_PUBLIC_WEB_API_URL
```

Không dùng bản `dist/ui-review` làm bản chạy ứng dụng thật; đó là build trỏ API fixture cục bộ. Artifact đã export đầy đủ các nền tảng nằm ở `dist/ui-production`, dùng cấu hình môi trường frontend bình thường tại lúc export. Lệnh export không tự deploy/publish.
