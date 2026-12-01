# Chẩn đoán kết nối Expo Go — StudyAI

Ngày kiểm tra: 01/12/2026, múi giờ UTC+7. Workspace `D:\DACN2`, frontend `mobile-rn`, backend FastAPI `backend`.

## Kết luận có bằng chứng

1. **Cấu hình API native đang sai IP máy tính hiện tại.** `mobile-rn/.env` chứa `EXPO_PUBLIC_API_URL=http://192.168.1.17:8000`; `ipconfig` cho thấy card **Wi-Fi 2 hiện có IPv4 192.168.1.4**, gateway 192.168.1.1. Adapter Ethernet 2 có 192.168.56.1 nhưng không có default gateway; không chọn nó làm IP Wi-Fi cho điện thoại. Chưa kiểm tra 192.168.1.17 thuộc thiết bị nào, nhưng nó không phải IP Wi-Fi hiện tại của máy backend.
2. `src/services/api.ts` chọn `EXPO_PUBLIC_API_URL` trên Android/iOS, chỉ dùng `EXPO_PUBLIC_WEB_API_URL` khi `Platform.OS === 'web'`. Vì vậy `http://localhost:8000` của biến WEB là hợp lệ khi chạy trình duyệt trên chính PC, không phải lỗi native. `0.0.0.0` chỉ là địa chỉ bind server, không đặt nó làm URL API trên điện thoại.
3. Trước khi khởi động các server chẩn đoán, kiểm tra netstat không thấy listener ở các cổng 8000/8081. Trong lượt này đã chạy FastAPI và Metro thực tế, xác minh cả hai listen `0.0.0.0`.
4. Backend chạy ngoài sandbox trả **200** cho `/health`, `/health/db`, `/docs` qua cả loopback và IPv4 LAN; `/openapi.json` cũng trả 200 trong kiểm tra ban đầu. `/health/db` báo `connected=true`. Không có bằng chứng lỗi kết nối Neon trong môi trường chạy bình thường này.
5. Metro LAN chạy thành công, `GET /status` trả `packager-status:running`, URL Expo Go được tạo là **`exp://192.168.1.4:8081`**. Endpoint `/_expo/open?platform=android&runtime=expo` trả runtime `expo`, URL thực có thêm các cờ `__expo_disable_*`; iOS cũng trả cùng địa chỉ LAN.
6. Đã khởi động lại Metro với IP API đúng **chỉ bằng biến của process**, không sửa `.env`. Tải bundle từ manifest qua LAN được HTTP 200 cho cả Android/iOS. Kiểm tra byte nội dung bundle: có `http://192.168.1.4:8000`, không có `http://192.168.1.17:8000`. Điều này chứng minh cấu hình được nhúng đúng khi build, không chứng minh JavaScript đã chạy trên điện thoại.
7. **Tunnel chưa tạo thành công.** Lần thử mặc định báo không tạo được signed tunnel URL, có thể do quyền tài khoản hoặc dịch vụ. Fallback `--tunnel ngrok` yêu cầu `@expo/ngrok@^4.1.0` chưa cài; đã từ chối cài global. Lần thử tunnel ngoài sandbox bị automatic approval review chặn vì dev bundle sẽ có URL công khai qua bên thứ ba; đã hỏi quyền riêng và chưa có xác nhận tại lúc lập báo cáo. Không tìm cách vượt chặn, không cài package hoặc tạo tunnel khác.

IP sai giải thích được lỗi gọi API/đăng nhập, nhưng **chưa đủ để kết luận nguyên nhân mọi lỗi QR hoặc màn hình trắng**. Chưa nhận phiên bản hệ điều hành/Expo Go hoặc thông báo lỗi từ điện thoại.

## Những gì đã kiểm tra

### Cấu trúc và lệnh thực tế

- `mobile-rn/package.json`: entry `expo-router/entry`; scripts start/android/ios/web gọi Expo CLI local. Có scripts `test`, `typecheck`, `lint`.
- `mobile-rn/app.json`: Expo Router, SecureStore, Sharing và StatusBar plugins; scheme `studyai`; không phát hiện cần thay framework hoặc tạo native project để chẩn đoán.
- `src/app/_layout.tsx`: AuthProvider và Stack.Protected; trạng thái khôi phục phiên có loading/error/retry rõ ràng. `AuthContext` có thể gọi refresh khi có phiên đã lưu; API sai có thể gây màn hình “Chưa thể kết nối tài khoản”. Đây không đồng nghĩa crash/màn hình trắng.
- `backend/app/main.py`: ASGI entry `app.main:app`, có `/docs`, `/openapi.json`, `/health`, `/health/db`; không thấy startup tự chạy migration hoặc tạo bảng.
- Node v25.9.0, npm 11.12.1. Chưa có bằng chứng Node là nguyên nhân lỗi; Metro đã bundle thành công trên phiên bản này.

### SDK và native dependencies

| Thành phần | Đã cài |
|---|---|
| Expo package | 58.1.0; manifest SDK 58.0.0 |
| React / React DOM | 19.3.0 |
| React Native | 0.88.1 |
| expo-router | 58.0.33 |
| expo-document-picker | 58.0.5 |
| expo-secure-store | 58.0.3 |
| expo-file-system | 58.0.15 |
| expo-sharing | 58.0.24 |
| react-native-screens | 4.30.1 |
| react-native-safe-area-context | 5.11.1 |

Đối chiếu `expo/bundledNativeModules.json` và chạy `npx.cmd expo install --check` ngoài sandbox: **Dependencies are up to date**. Không chạy `--fix`, không nâng/hạ package. Lần kiểm tra offline trước đó có cảnh báo độ tin cậy; kết luận tương thích dựa trên lần online thành công và manifest đi kèm SDK.

Expo Go trên điện thoại phải hỗ trợ **SDK 58**. Chưa biết version thực tế đã cài nên không khẳng định thiết bị tương thích. Trang tải chính thức cho [Expo Go SDK 58 Android](https://expo.dev/go?sdkVersion=58&platform=android&device=true) đang trỏ tới Play Store. Các module [DocumentPicker](https://docs.expo.dev/versions/v58.0.0/sdk/document-picker/), [SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/), [FileSystem](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/), [Sharing](https://docs.expo.dev/versions/v58.0.0/sdk/sharing/) có hỗ trợ Expo Go theo tài liệu SDK 58; thao tác native trên máy thật vẫn chưa được thử.

Trên iPhone, nếu Expo Go báo yêu cầu tài khoản, đăng nhập Expo CLI và Expo Go bằng cùng tài khoản theo [hướng dẫn chính thức](https://docs.expo.dev/get-started/start-developing/). Không suy đoán đây là lỗi tài khoản nếu chưa thấy thông báo thiết bị.

### Firewall và mạng

- Wi-Fi 2 hiện thuộc profile **Public**. Windows Firewall bật trên Domain/Private/Public; DefaultInboundAction hiển thị NotConfigured, không tự suy ra policy hiệu lực là Allow/Block từ giá trị này.
- Có rule inbound **Allow/Public** cho `C:\Program Files\nodejs\node.exe` đang sử dụng và Python 3.10/3.14 cài trên máy. Venv backend chạy Python 3.10. Có 13 rule inbound Block tổng cộng, chưa kết luận chúng liên quan ứng dụng.
- Chưa sửa NetworkCategory, rule, registry hoặc tắt firewall. Việc PC tự gọi được IP LAN của mình không kiểm tra đầy đủ đường truyền vào từ điện thoại; **Firewall/antivirus/AP isolation/VPN vẫn là nghi ngờ**, không phải nguyên nhân đã chứng minh.
- Trong sandbox, đọc cấu hình firewall bị Access denied; gọi database health có OperationalError/503 và check dependency online có EACCES. Các kiểm tra tương ứng ngoài sandbox đạt. Không trình bày các lỗi môi trường agent đó như lỗi ứng dụng bình thường.

## Bảng kết quả

| Kiểm tra | Trạng thái | Phạm vi |
|---|---|---|
| IP API lưu trong frontend .env phù hợp Wi-Fi hiện tại | **FAIL** | 192.168.1.17 khác 192.168.1.4; chưa sửa file. |
| Native API đúng trong bundle process chẩn đoán | **PASS** | Override process đúng IP, bundle không còn URL cũ. |
| Frontend tests | **PASS** | 27 tests: API 5, Flashcard 5, planner 5, learning 7, presentation 5. |
| TypeScript | **PASS** | `npm.cmd run typecheck`, exit 0. |
| Lint | **PASS** | `npm.cmd run lint`, exit 0. |
| Dependency SDK check | **PASS** | Online `expo install --check`, không cài/sửa dependency. |
| Metro khởi động và LAN URL | **PASS** | Listen 0.0.0.0:8081, exp://192.168.1.4:8081. |
| Android bundle qua LAN từ PC | **PASS** | HTTP 200, 6.150.018 bytes sau đổi API process; 1365 modules. |
| iOS bundle qua LAN từ PC | **PASS** | HTTP 200, 6.166.970 bytes sau đổi API process; 1368 modules. |
| FastAPI bind | **PASS** | 0.0.0.0:8000; startup hoàn tất. |
| Health/docs/OpenAPI | **PASS** | HTTP 200 từ PC; /health/db connected=true ngoài sandbox. |
| Tunnel mặc định — lần thử ban đầu | **FAIL** | Không tạo được signed tunnel URL; nguyên nhân quyền/dịch vụ chưa phân biệt được với sandbox. |
| Tunnel ngrok | **NOT TESTED end-to-end** | Preflight chặn vì thiếu @expo/ngrok; chưa cài. |
| Tunnel ngoài sandbox / URL công khai thực tế | **NOT TESTED** | Approval review từ chối; chờ quyền rõ ràng trước khi tạo. |
| Đọc profile/rule firewall | **PASS** | Chỉ đọc; không chứng minh đường truyền từ thiết bị. |
| Điện thoại truy cập 8000/8081 | **NOT TESTED** | Cần mở URL từ điện thoại. |
| Expo Go đúng version, QR, native runtime/JS | **NOT TESTED** | Chưa có dữ liệu trực tiếp từ thiết bị. |
| Đăng nhập/refresh thực từ điện thoại | **NOT TESTED** | Không gửi POST auth lên production để kiểm tra. |

Log Metro chỉ ghi bundle do các request chẩn đoán từ PC và warning NO_COLOR/FORCE_COLOR, không có syntax/resolve error trong các lượt bundle đã chạy. Chưa có log JavaScript/crash/request xác minh bắt nguồn từ điện thoại. Không coi thiếu log lỗi là máy thật PASS.

## Lệnh chạy từ PowerShell trong VS Code

Các server tạm do phiên chẩn đoán tạo được dừng sau khi kiểm tra; chạy lại trong hai terminal của bạn để nhìn được QR và log. Nếu đang có server riêng chiếm cổng, xác minh terminal đó và Ctrl+C tại chính terminal của nó trước; không kill tất cả Python/Node.

### Terminal 1 — Backend

```powershell
cd D:\DACN2\backend
$env:AI_ENABLED='false'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

Không cần Administrator để khởi động server bình thường. Lệnh dùng cấu hình database hiện có nhưng không migration/seed hoặc tự gọi AI. Chỉ mở health/docs để chẩn đoán; không upload, đăng ký tài khoản test hoặc thực hiện thao tác ghi Neon production trong bài kiểm tra mạng này.

### Terminal 2 — Expo Go LAN, API đúng chỉ trong terminal

```powershell
cd D:\DACN2\mobile-rn
$env:EXPO_PUBLIC_API_URL='http://192.168.1.4:8000'
$env:EXPO_PUBLIC_WEB_API_URL='http://localhost:8000'
$env:REACT_NATIVE_PACKAGER_HOSTNAME='192.168.1.4'
Remove-Item Env:EXPO_OFFLINE -ErrorAction SilentlyContinue
npx.cmd expo start --go --lan --clear --port 8081
```

IP này đúng **tại lúc kiểm tra**. Nếu đổi Wi-Fi hoặc DHCP cấp IP mới, chạy `ipconfig` và thay cả hai chỗ 192.168.1.4 bằng IPv4 card Wi-Fi đang có gateway. Không chọn 192.168.56.1 của mạng ảo. Các biến trên chỉ thuộc terminal; không sửa PATH/biến Windows lâu dài. `REACT_NATIVE_PACKAGER_HOSTNAME` dùng để tránh Metro chọn nhầm adapter nếu máy có nhiều card.

API native cần dùng: **`http://192.168.1.4:8000`**. QR/Metro: **`exp://192.168.1.4:8081`**. Hai cổng có chức năng khác nhau. Nếu muốn lưu lâu dài sau khi xác nhận, sửa riêng giá trị EXPO_PUBLIC_API_URL trong `mobile-rn/.env`, giữ các biến khác, rồi restart Metro/reload Expo Go. Lượt này không sửa file đó hoặc source code.

### Kiểm tra ngay trên PC

```powershell
Invoke-RestMethod http://192.168.1.4:8000/health
Invoke-RestMethod http://192.168.1.4:8000/health/db
Invoke-WebRequest http://192.168.1.4:8081/status -UseBasicParsing
Invoke-RestMethod 'http://192.168.1.4:8081/_expo/open?platform=android&runtime=expo'
netstat -ano -p tcp | Select-String ':8000 .*LISTENING|:8081 .*LISTENING'
```

Không dùng `/health` đơn lẻ để khẳng định database hoặc Gemini hoạt động; endpoint này chỉ báo liveness. Có thể xem schema API tại `http://192.168.1.4:8000/docs`.

### Tunnel — chỉ sau khi cho phép URL public

Lệnh local CLI hỗ trợ được xác minh bằng `expo start --help`:

```powershell
cd D:\DACN2\mobile-rn
Remove-Item Env:EXPO_OFFLINE -ErrorAction SilentlyContinue
npx.cmd expo start --go --tunnel --port 8082
# Nếu dịch vụ Expo không tạo signed URL, fallback ngrok cần cài @expo/ngrok trước:
# npx.cmd expo start --go --tunnel ngrok --port 8082
```

Chưa thực hiện tạo URL ngoài sandbox sau khi bị chặn và chưa cài ngrok. Không có URL tunnel thành công để cung cấp. URL được CLI cấp khi khởi động, không tự bịa hostname. Nếu có yêu cầu login Expo, người dùng tự đăng nhập; không chia sẻ password/token trong chat. Tunnel có URL public và chỉ chuyển tiếp Metro, **không tự làm FastAPI port 8000 truy cập được qua Internet**. Điện thoại dùng 4G/tunnel nhưng vẫn gọi API 192.168.1.4 có thể tải app được rồi thất bại ở backend. Ưu tiên cùng Wi-Fi/LAN cho bài kiểm tra này. Tham khảo [Expo CLI](https://docs.expo.dev/more/expo-cli/) và cú pháp local SDK 58 đã kiểm tra.

## Ba nhóm lỗi và cách phân biệt trên điện thoại

### A. Không quét/mở hoặc không kết nối được QR

1. Cả PC và điện thoại cùng Wi-Fi đáng tin cậy, không dùng guest Wi-Fi. Tạm ngắt VPN/proxy nếu có thể, không tắt firewall toàn bộ.
2. Mở trình duyệt điện thoại đến `http://192.168.1.4:8081/status`: phải thấy `packager-status:running`.
3. Nếu URL không mở: kiểm tra Wi-Fi/VPN, router chặn thiết bị giao tiếp (AP/client isolation), firewall/antivirus chặn inbound TCP 8081. Nếu Wi-Fi gia đình đáng tin, kiểm tra Network profile/Allow an app của Windows; chỉ sửa rule sau khi bạn đồng ý, không cần mở toàn bộ cổng hoặc tắt firewall.
4. Nếu URL mở được nhưng Expo Go không mở: kiểm tra hỗ trợ SDK 58, quét QR mới từ đúng Metro LAN, không dùng QR/IP cũ 192.168.1.17. Nếu có tùy chọn nhập URL, dùng `exp://192.168.1.4:8081`.
5. Nếu iPhone báo tài khoản, làm theo thông báo và đăng nhập cùng tài khoản Expo. Ghi lại nguyên văn thông báo lỗi, hệ điều hành và version Expo Go.

### B. Expo Go mở nhưng lỗi hoặc màn hình trắng

1. Xác nhận có dòng `Android Bundled`/`iOS Bundled` khi chính điện thoại mở, hoặc chụp lỗi Expo Go. Các dòng bundle trong lượt chẩn đoán này do PC chủ động tải, chưa chứng minh máy thật kết nối.
2. Nếu báo incompatible SDK/native module missing: đối chiếu Expo Go SDK 58; không tự hạ version toàn bộ dự án hoặc thêm native module.
3. Nếu tải bundle rồi crash/LogBox đỏ: lấy nội dung lỗi và stack trace từ Expo Go/Metro. TypeScript/lint/bundle PASS không loại trừ lỗi runtime native.
4. Nếu màn hình “Chưa thể kết nối tài khoản”: kiểm tra URL API và `/health`, bấm Thử lại sau khi sửa IP/reload. Không xóa phiên/dữ liệu app khi chưa xác định cần thiết.
5. Đổi biến EXPO_PUBLIC rồi khởi động lại Metro, đóng/mở hoặc Reload app; bundle cũ có thể tiếp tục giữ IP cũ. Chưa có stack trace thiết bị nên chưa sửa code theo suy đoán.

### C. App mở nhưng đăng nhập/gọi backend thất bại

1. Trình duyệt điện thoại mở `http://192.168.1.4:8000/health` và `http://192.168.1.4:8000/docs`.
2. Nếu 8081 được nhưng 8000 không: kiểm tra backend `--host 0.0.0.0`, Python/Firewall port 8000 và máy có cùng Wi-Fi. Tunnel Metro không giải quyết kết nối backend.
3. Nếu health/docs đều mở nhưng app không gọi API: xác nhận bundle dùng EXPO_PUBLIC_API_URL đúng IP như lệnh trên, không localhost hoặc URL Metro 8081. Reload app.
4. Phân biệt timeout/network error với HTTP 401 (token/tài khoản), 422 (input), 503 (backend/database). Không mặc định mọi lỗi đăng nhập là firewall. CORS là vấn đề trình duyệt Web; chưa có bằng chứng lỗi CORS trên native Expo Go.
5. Muốn kiểm tra đăng nhập thật, dùng môi trường/tài khoản test phù hợp; lượt chẩn đoán không POST auth hay ghi Neon production. Không gửi mật khẩu/token/API key cùng log lỗi.

## Những kết quả cần người dùng xác nhận

- Android/iOS, phiên bản Expo Go, thông báo lỗi gốc.
- Trên điện thoại: `/health` port 8000 mở được hay không; `/status` port 8081 mở được hay không.
- Quét QR mới: có vào màn hình đăng nhập hay báo lỗi gì; nếu màn hình trắng, cung cấp lỗi LogBox/stack trace và thời điểm mở.
- Nếu được phép thử đăng nhập trong môi trường test: phản hồi network/HTTP thực tế; hiện chưa đánh dấu PASS.

Không sửa source/backend/.env/mobile-rn/.env, không thay firewall, không migration/ghi Neon production, không gọi Gemini, không commit/push trong lượt chẩn đoán. `AI_ENABLED=false` trong file cấu hình đã được xác minh giữ nguyên. File mới duy nhất phục vụ yêu cầu là báo cáo này; Metro chỉ sinh cache/type tự động trong các thư mục phát triển.
