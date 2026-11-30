# Bao cao Giai doan 2

Ngay thuc hien: 26/11/2026. Giai doan 2 xay dung giao dien va dieu huong voi du lieu mau theo ke hoach.

## Pham vi da hoan thanh

- Splash Screen co thoi gian hien thi ngan va nhan "Ban minh hoa".
- Trang dang nhap/dang ky minh hoa voi validation email, ten va mat khau.
- Nut "Kham pha ban minh hoa" de vao ung dung ma khong tao tai khoan.
- Trang chu co thong ke tong quan va cac thao tac chuy den mon hoc/tai lieu/lich su.
- Danh sach mon hoc co tim kiem, them mon trong phien va man hinh chi tiet.
- Thu vien tai lieu co tim kiem, loc theo mon hoc va luong xem truoc PDF mau.
- Khong gian tai lieu co:
  - doc van ban mau tung trang;
  - tom tat soan san;
  - hoi dap theo kich ban;
  - trac nghiem mau va cham diem trong phien.
- Lich su hoat dong ghi cac thao tac trong phien RAM.
- Ho so cho phep mo phong loading, empty, error va thoat phien.
- Material 3, NavigationRail cho man hinh rong va NavigationBar cho man hinh nho.
- Cac widget dung chung va repository du lieu mau duoc tach thanh cac phan rieng.

## Ma nguon lien quan

| Nhom | Vi tri |
|---|---|
| Entry point | `mobile/lib/main_study.dart` |
| MaterialApp | `mobile/lib/app/study_demo_app.dart` |
| Theme | `mobile/lib/core/theme/app_theme.dart` |
| Shell minh hoa | `mobile/lib/demo/features/shell/demo_shell.dart` |
| Du lieu va nghiep vu phien | `mobile/lib/demo/data/demo_repository.dart` |
| Du lieu tai lieu mau | `mobile/lib/demo/data/demo_fixtures.dart` |
| Widget dung chung | `mobile/lib/demo/widgets/demo_widgets.dart` |
| Test widget va repository | `mobile/test/demo_app_test.dart`, `mobile/test/demo_repository_test.dart` |

## Ket qua kiem tra thuc te

| Lenh | Ket qua |
|---|---|
| `flutter analyze --no-pub` | Khong co issue |
| `flutter test --no-pub` | Tat ca 15 test Flutter dat |
| `flutter build web --no-pub -t lib/main_study.dart` | Build Web thanh cong |
| `flutter devices` | Chrome, Edge va Windows san sang; emulator-5554 dang offline |

Test Giai doan 2 xac minh luong auth minh hoa, tim kiem mon hoc, them mon, doc tai lieu, hoi dap theo kich ban, cham quiz, lich su, luong tai PDF mau, cac trang thai giao dien va responsive co ban.

Day chi la kiem thu widget va repository trong moi truong Flutter test. Khong thay the cho viec chay thu tay tren Android.

## Gioi han co y thuc

- Khong co Firebase Authentication.
- Khong co Cloud Firestore hoac Firebase Storage.
- Khong tai PDF len tu may nguoi dung.
- Khong trich xuat PDF; noi dung hien thi la van ban mau.
- Khong goi API AI; tom tat va hoi dap la noi dung kich ban co san.
- Dữ liệu chi luu trong RAM va bi dat lai khi tai lai hoac thoat phien.
- Endpoint `/health` van chi xac nhan backend dang hoat dong.

## Cach demo

```powershell
cd D:\DACN2\mobile
& 'D:\DACN2\flutter\bin\flutter.bat' run -d chrome -t lib/main_study.dart
```

Chon **Kham pha ban minh hoa** de bat dau nhanh. Xem [DEMO_GUIDE.md](DEMO_GUIDE.md) de co kịch ban demo tung buoc.

## Chuyen sang Giai doan 3

Giai doan tiep theo can co thong tin Firebase project:

1. Firebase project va application config cho Web/Android.
2. Firebase Authentication provider va quy tac bat buoc email.
3. Cloud Firestore rules va chi so can thiet.
4. Thong nhat loi dang nhap/dang ky va quy trinh dang xuat.
5. Xac minh Firebase ID token o FastAPI truoc khi ket noi backend nghiep vu.

Nen hoan tat cau hinh thuc te va test dang nhap truoc khi bat dau Giai doan 4 quan ly mon hoc va PDF.
