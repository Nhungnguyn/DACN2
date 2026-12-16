# Luồng học tập StudyAI

## Bản đồ điều hướng

Source trước phiên này đã có năm tab chính. Bảng dưới ghi lại phần thay đổi về trách nhiệm và đích đến của các thao tác. Các đường dẫn tiếp tục dùng Expo Router theo tệp. [Tài liệu Expo Router](https://docs.expo.dev/router/introduction/)

| Vị trí hoặc thao tác | Trước | Sau |
| --- | --- | --- |
| Trang chủ `/` | Có các trạng thái theo dữ liệu. Bài hôm nay lấy từ bảng tổng hợp dùng chung giữa các lộ trình. | Đọc lịch của đúng lộ trình theo ngày của lộ trình đó. Hiển thị bài hôm nay, bài tiếp theo khi lịch hôm nay trống, hoặc tổng kết khi đã hoàn thành. Tài khoản mới có nút thêm tài liệu và lối vào Gia sư AI, Ôn tập. |
| Lộ trình `/study` | Lặp danh sách bài hôm nay và hiển thị các lộ trình chung một nhóm. | Đưa lộ trình đang học lên đầu và gom các lộ trình còn lại bên dưới. Lịch nằm trong chi tiết `/study/plans/[id]`. |
| Mục tiêu `/study/new`, `/study/edit/[id]` | Wizard tạo và form chỉnh mục tiêu dùng chung lịch xem trước. Phương pháp Gemini có thể xuất hiện khi server cũ thiếu thông tin cấu hình. | Wizard vẫn gồm nguồn, mục tiêu, phương pháp và xác nhận. Chỉnh mục tiêu vẫn xem lịch hiện tại và lịch dự kiến trước khi lưu. Wizard cho bắt đầu Gemini khi phiên được duyệt để chạy hai bước. |
| Bài học `/study/tasks/[id]` | Ba tab bài học đã có. Bài rule-based thiếu lối tạo Quiz trong tab Quiz nhanh nếu chưa có bộ đề gắn với bài. | Trang chủ và lịch mở cùng bài qua ID. Hiển thị bài tiên quyết từ API. Với bài có nội dung xác minh, tạo Quiz theo bài. Với nhiệm vụ đọc cơ bản, có thể mở luồng tạo Quiz độc lập từ PDF nguồn. |
| Tài liệu `/documents` | Bộ lọc môn vẫn có thể hiện thẻ xác nhận upload của môn khác. | Thẻ xác nhận theo bộ lọc môn giống danh sách PDF. Quản lý môn vẫn mở tại `/subjects`. Đọc PDF, tóm tắt, Chat và bộ đề đã lưu vẫn ở chi tiết tài liệu. |
| Ôn tập `/review` | Nút tạo đề đi sang thư viện. Chủ đề cần ôn chỉ lấy từ một lộ trình được chọn riêng. | Nút tạo đề mở trực tiếp bộ chọn PDF, sau đó tới `/learning/create-quiz` với đúng ID. Đánh giá lấy từ các bài theo chủ đề thuộc tài khoản. Quiz theo PDF, Quiz theo bài, kết quả, câu sai và Flashcard vẫn truy cập từ Ôn tập. |
| Đối chiếu nguồn ở kết quả Quiz | Mở trang chi tiết PDF dù nút ghi số trang. | Mở đúng trang của PDF qua API có xác thực. |
| Cá nhân `/personal` | Hồ sơ và liên kết thống kê. | Thống kê tách lộ trình, điểm Quiz, tự đánh giá Flashcard, đánh giá theo bài và ôn theo trang PDF. Hồ sơ giữ route cũ. |
| Gia sư AI `/chat` | Route phụ, truy cập từ Trang chủ và các nguồn. | Giữ route, lịch sử và phạm vi tài liệu, bài học hoặc câu sai đã xác minh. |

Khi có nhiều lộ trình chưa hoàn thành và còn thời hạn, Trang chủ và tab Lộ trình ưu tiên ngày thi gần nhất. Nếu cùng ngày thi, ưu tiên lộ trình tạo gần đây. Lịch hôm nay theo ngày do API trả về cho kế hoạch đó.

## Dữ liệu và API

- Giữ API hiện có cho tài liệu, hồ sơ, hội thoại, Quiz, Flashcard, mục tiêu, lịch, tiến độ và điều chỉnh lịch. Bộ lọc `unfinished` bổ sung vào API danh sách bài. API chi tiết bài trả thêm danh sách bài tiên quyết có quyền truy cập.
- `GET /study/assessments` đọc kết quả Quiz có snapshot và gắn với bài theo chủ đề. Ôn tập, Trang chủ và thống kê có thể đọc đánh giá độc lập với thuật toán xếp lịch. Cần ít nhất hai lượt có trả lời và tổng cộng năm câu đã trả lời. Dưới 70% đúng thì đề xuất ôn. Câu bỏ trống có mặt trong kết quả và màn ôn câu sai, còn ngưỡng đánh giá chủ đề dùng các câu đã trả lời.
- Đề xuất điều chỉnh ngày, thời lượng hoặc thứ tự đi qua luồng xem trước và xác nhận hiện có. Backend kiểm tra phiên bản và dữ liệu đã thay đổi trước khi áp dụng. Xếp lại lịch thủ công dùng thao tác xác nhận cho các bài còn lại của lộ trình.
- Quy trình rule-based xếp lịch từ dữ liệu đã lưu. Quy trình Gemini lấy phạm vi và ngân sách qua API, phân tích nguồn, dừng để người học xác nhận chủ đề, rồi soạn và xác minh bài. Bản nháp có lỗi nguồn không thể xuất bản.
- Kiểm tra chỉ đọc trên Neon TEST xác nhận Alembic `20261216_0005` và 18 bảng ứng dụng. Source migration `20261216_0005_study_lesson_content.py` lưu nội dung bài kèm quyền sở hữu bằng JSONB. Báo cáo cũ ghi `0004`, còn kết quả kết nối hiện tại xác nhận mốc mới hơn.

## Cách kiểm tra

| Luồng | Thao tác và kết quả cần thấy |
| --- | --- |
| Tài khoản mới | Đăng ký trong môi trường TEST cô lập. Trang chủ hiển thị **Thêm tài liệu**. Tạo môn, tải PDF và quay lại Trang chủ để thấy tên môn, PDF và nút **Tạo lộ trình học tập**. |
| Tạo và sửa lộ trình | Chọn PDF, mục tiêu, phương pháp theo quy tắc và xem lịch trước khi lưu. Vào chi tiết và chọn **Chỉnh mục tiêu**. Đổi thời lượng, đối chiếu hai lịch rồi xác nhận. |
| Lịch và hoàn thành bài | Mở cùng bài từ Trang chủ và chi tiết lộ trình. Kiểm tra trạng thái trước khi bấm **Hoàn thành bài học**, sau đó tải lại. Nếu hôm nay trống, kiểm tra thông báo và ngày của bài tiếp theo. |
| PDF và Gia sư AI | Mở chi tiết PDF đã trích văn bản nhưng chưa lập chỉ mục. Chọn **Hỏi AI về tài liệu này** và kiểm tra nút gửi bị khóa đến khi nguồn sẵn sàng. Đổi bộ lọc môn trong Tài liệu, sau đó thử URL của PDF bằng tài khoản TEST khác. |
| Ôn tập | Từ **Ôn tập**, chọn **Chọn PDF để tạo đề**. Với bài đã xác minh, mở tab **Quiz nhanh** để tạo đề liên kết bài. Nộp bài, mở lịch sử, xem câu sai và mở trang PDF nguồn. |
| Bài học và thẻ | Mở bài đã xác minh, xem nguồn và câu tự kiểm tra. Lưu câu hỏi thành thẻ, ôn và ghi nhận mức độ nhớ. Tài khoản chưa có bộ thẻ thấy trạng thái trống. |
| Gợi ý cải thiện | Với Quiz gắn bài, tạo hai lượt có tối thiểu năm câu đã trả lời và dưới 70% đúng. Ôn tập mở đúng bài từ gợi ý. Xem các thay đổi trước khi xác nhận lịch mới. |
| Gemini | Dùng fixture kiểm thử để xác nhận chủ đề trước khi soạn. Fixture trích dẫn sai trang phải hiện lỗi và không cho lưu lộ trình. |

## Tệp thay đổi

- Backend gồm `app/api/study_plans.py`, `app/schemas/study_curriculum.py`, `app/services/study_adaptation.py` và `tests/test_study_curriculum.py`.
- Trang chủ và Tài liệu dùng `src/features/library/screens/HomeScreen.tsx`, `DocumentsScreen.tsx`, `src/features/library/components/LibraryUI.tsx` và `QuizSourcePicker.tsx`.
- Lộ trình dùng `src/features/study/DashboardScreen.tsx`, `PlanDetailScreen.tsx`, `PlanFormScreen.tsx`, `CurriculumPanel.tsx`, `TaskDetailScreen.tsx`, `components.tsx` và `planSelection.ts`.
- Ôn tập dùng `src/features/learning/ReviewHubScreen.tsx`, `StatisticsScreen.tsx` và `QuizResultScreen.tsx`. API frontend nằm trong `src/services/studyPlans.ts`.
- Kiểm thử frontend nằm trong `tests/study-plans-client.test.mjs` và `scripts/browser-completion-test.mjs`.

## Kết quả xác minh

| Kiểm thử | Kết quả |
| --- | --- |
| Backend `pytest -q` | 238 đạt, 30 bài tích hợp PostgreSQL opt-in được bỏ qua. |
| Frontend `npm test`, TypeScript và ESLint | 39 bài đạt, cả kiểm tra kiểu và lint đều đạt. |
| Chrome với HTTP fixture | Đạt kiểm thử năm tab, deep link, Chat lịch sử, chọn PDF, trạng thái tính năng, lỗi tải lại và responsive. [Kết quả](.expo/ui-review/590b0c1a-84ee-4e9e-8383-0b6503c8e035/result.json) |
| Chrome với FastAPI thật | Đạt luồng đăng ký, tải PDF, Quiz, từ chối truy cập PDF ngoài quyền sở hữu, lịch, Gemini hai bước bằng fixture, đánh giá chủ đề và lưu dữ liệu qua khởi động lại. Dữ liệu đặt trong SQLite và kho tệp riêng của lượt kiểm thử. [Kết quả](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/result.json) |
| Neon TEST | Đọc schema thành công ở `20261216_0005`. Một [báo cáo kiểm thử có sẵn](../backend/.test-artifacts/lesson-restart-75082a925d754b2180553fe20507462d/result.json) ghi nhận JSONB còn sau khởi động lại với nội dung fixture. Phiên này xác minh lại schema và chạy kiểm thử khởi động lại trên SQLite. |
| Gemini thật | Chưa xác minh thành công trong phiên này. [Kết quả có sẵn của phiên thử được duyệt](../backend/.test-artifacts/manual-backend/curriculum-approved-result.json) ghi nhận bản nháp thất bại. |

## Ảnh chụp Chrome

| Màn hình | 320 px | 390 px | 768 px | 1440 px |
| --- | --- | --- | --- | --- |
| Trang chủ đang học | [320](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/home-active-plan-320.png) | [390](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/home-active-plan-390.png) | [768](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/home-active-plan-768.png) | [1440](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/home-active-plan-1440.png) |
| Chi tiết lộ trình | [320](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/plan-detail-320.png) | [390](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/plan-detail-390.png) | [768](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/plan-detail-768.png) | [1440](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/plan-detail-1440.png) |
| Bài học | [320](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/lesson-detail-320.png) | [390](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/lesson-detail-390.png) | [768](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/lesson-detail-768.png) | [1440](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/lesson-detail-1440.png) |
| Ôn tập | [320](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/review-hub-320.png) | [390](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/review-hub-390.png) | [768](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/review-hub-768.png) | [1440](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/review-hub-1440.png) |

Các trạng thái và thao tác khác gồm [tài khoản mới](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/home-empty-390.png), [có PDF và chưa có lộ trình](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/home-library-390.png), [hôm nay trống](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/home-no-lesson-today.png), [hoàn thành lộ trình](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/study-goal-and-today.png), [xem trước khi chỉnh mục tiêu](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/edit-goal-preview.png), [tài liệu theo môn](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/documents-by-subject.png), [đánh giá kiến thức](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/statistics-knowledge.png) và [Gemini fixture bị từ chối vì sai trang nguồn](../backend/.test-artifacts/completion-35f0c666-3cd4-4ffa-b439-2563b6339d39/curriculum-source-rejected.png).

## Phạm vi xác minh

Ảnh tham chiếu tám màn hình chưa có trong tệp đính kèm của phiên này. Giao diện dùng hệ màu xanh ngọc và trắng hiện có. Xác minh Gemini thật cần phê duyệt PDF, phạm vi và ngân sách. Kiểm thử iPhone và Android cần thiết bị tương ứng. Các lượt ghi thử hoặc thay đổi schema trên Neon và triển khai Production cần được phê duyệt riêng.

## Bản giao diện theo ảnh tham chiếu

Ảnh tám màn hình được gửi ở lượt sau. Trang chủ dùng mascot, banner lộ trình xanh ngọc và lưới công cụ ba cột. Các màn con dùng tiêu đề giữa, nút quay lại và nhấn màu theo mục đích. Lịch có ô ngày và danh sách dạng dòng thời gian. Bài học có minh họa xanh lam, tab gạch dưới và khối ví dụ riêng. Gia sư AI có avatar và bong bóng hội thoại nhạt. Quiz dùng lựa chọn dạng radio, thẻ ghi nhớ có nút lật rõ ràng, còn vòng thống kê đọc số bài hoàn thành thực tế.

### Ảnh giao diện mới trên Chrome

| Màn hình | Ảnh ở 390 px |
| --- | --- |
| Trang chủ | [Xem ảnh](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/home-active-plan-390.png) |
| Tạo lộ trình | [Xem ảnh](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/plan-wizard-390.png) |
| Chi tiết lộ trình | [Xem ảnh](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/plan-detail-390.png) |
| Bài học | [Xem ảnh](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/lesson-detail-390.png) |
| Gia sư AI | [Xem ảnh](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/lesson-tutor-response.png) |
| Bài kiểm tra | [Xem ảnh](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/quiz-take-real-api.png) |
| Thẻ ghi nhớ | [Xem ảnh](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/flashcards-front-390.png) |
| Tiến độ học tập | [Xem ảnh](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/statistics-knowledge.png) |

TypeScript, ESLint và 39 bài kiểm thử frontend đều đạt. Hai lượt Chrome trên bản giao diện mới đạt kiểm thử luồng và responsive tại 320, 390, 768 và 1440 px. [FastAPI cục bộ với dữ liệu cô lập](../backend/.test-artifacts/completion-4bd530da-e96b-41ef-b745-355ce85ab92a/result.json) · [HTTP fixture](.expo/ui-review/e68665f5-78d5-4f72-bf07-d4884ad8c0b8/result.json)

### Minh họa

Hai ảnh PNG nền trong suốt được tạo bằng công cụ ImageGen tích hợp và tối ưu kích thước cho ứng dụng.

- [Mascot cú đọc sách](assets/study-mascot.png). Prompt “Use case: illustration-story. Create a transparent PNG app asset. One original adorable small snow-white round baby owl student, dark navy graduation cap with a gold tassel, clutching a rich jade-green open book and smiling, subtle pearly body shading, flippers holding the book, dark soft cartoon outlines, two small floating turquoise twinkles. Cute polished contemporary Vietnamese study app aesthetic, pastel, simple silhouette easy to read at 120px. Centered full figure, minimal padding, actual transparency, no background, no ground, no letters or typography.”
- [Minh họa bài học](assets/study-lesson.png). Prompt “Use case: stylized-concept. Create a transparent PNG app asset for the right side of a pastel periwinkle lesson banner. Object: a modern open dark blue laptop in isometric three-quarter perspective, screen showing only graphic blue checklist marks and lines, with one small mint-green sparkle. Stylized editorial app illustration, sculpted paper-like forms, blue shading and clean edges, friendly, soft pastels, isolated silhouette. Centered with minimal padding. Actual transparency, no text, words, watermark, or background.”

## Dời lịch từng bài

Trong chi tiết lộ trình, tìm một bài chưa hoàn thành và chọn **Dời lịch bài này**. Chọn ngày học mới rồi xác nhận. API lưu lịch và nhật ký cho bài đó, kiểm tra quyền sở hữu, phiên bản, ngân sách học trong ngày, ngày thi và thứ tự bài tiên quyết. Chrome đã kiểm tra hủy thao tác, dời sang ngày mai, tải lại Trang chủ và mở đúng bài từ ngày mới. [Ảnh Chrome](../backend/.test-artifacts/completion-8ea0cdd3-b7a8-42af-ad64-6107b96186f4/move-lesson-390.png) · [Kết quả kiểm thử](../backend/.test-artifacts/completion-8ea0cdd3-b7a8-42af-ad64-6107b96186f4/result.json)

## Redesign mint theo bản yêu cầu tám màn hình

### Audit và thay đổi

- Tham chiếu là ảnh tám màn hình đã được cung cấp trong cuộc trò chuyện. Đường dẫn `docs/design-reference/studyai-ui-reference.png` chưa có trong workspace. Mascot đang dùng là ảnh minh họa đã tạo cho lượt thiết kế trước và có thể thay bằng asset chính thức.
- **Nền tảng**. Bộ theme trong `theme.ts` và các component `LibraryUI.tsx`, `PrimaryButton.tsx` thống nhất màu mint, trạng thái tải, khoảng cách, typography và vùng bấm. `DesktopSidebar.tsx` được gắn ở Root Layout có xác thực, và thiết bị nhỏ dùng bốn tab. Các đường dẫn Expo Router hiện có phục vụ cả sidebar, tab và deep link. [Tài liệu Expo Router](https://docs.expo.dev/router/advanced/tabs/)
- **Luồng học**. `HomeScreen.tsx` dùng sáu lối tắt, banner và trạng thái lịch hôm nay. `PlanFormScreen.tsx`, `ExamDateField.tsx` và `CurriculumPanel.tsx` hiển thị trạng thái PDF, chặn ngày thi sai và nối nút AI với quy trình duyệt và tạo bản nháp. `PlanDetailScreen.tsx` và `TaskDetailScreen.tsx` dùng thứ tự bài, ngày, trạng thái và chương từ backend cho timeline và điều hướng bài trước/sau.
- **Công cụ**. `ChatScreen.tsx` nối chip hỏi tiếp vào API gửi câu hỏi qua cùng hội thoại. `QuizTakeScreen.tsx` và `QuizPracticeScreen.tsx` tách làm bài ghi điểm khỏi luyện từng câu. `ReviewScreen.tsx` dùng hoạt ảnh lật và lưu đánh giá thật qua API Flashcard. Tài liệu và Quiz theo PDF giữ các route hiện tại.
- **Tiến độ**. `StatisticsScreen.tsx` dùng tuần lịch hoặc tháng lịch theo múi giờ thiết bị cho bộ lọc. Tỷ lệ bài hoàn thành trong kỳ lấy từ các bài đã xếp lịch của kỳ. Điểm Quiz trung bình và thẻ được đánh giá Nhớ/Dễ lấy từ lịch sử tương ứng. Đánh giá chủ đề tích lũy hiện trong chế độ Tất cả.
- **Tương thích**. Bộ kiểm thử phát hiện metadata chương mới lưu ở JSONB làm API bài học hiện có từ chối serialize. Response bài học quay lại đúng các trường theo schema hiện hành. Không cần migration cho redesign.

### Phạm vi còn phụ thuộc

Thông báo tài khoản và Quiz có giới hạn thời gian cần hỗ trợ backend riêng trước khi thêm nút hoặc đồng hồ. Ứng dụng hiển thị luồng Gemini khi máy chủ cấu hình và phạm vi được duyệt. Kiểm thử Chrome dùng FastAPI với SQLite cô lập và provider fixture, còn kiểm chứng Gemini thật, PostgreSQL tích hợp và thiết bị iOS/Android được theo dõi riêng.
