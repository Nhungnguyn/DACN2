import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile/app/study_demo_app.dart';
import 'package:mobile/demo/data/demo_repository.dart';
import 'package:mobile/demo/models/study_models.dart';

Future<void> tapText(WidgetTester tester, String text) async {
  final target = find.text(text).first;
  await tester.ensureVisible(target);
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void setSize(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

Future<void> openDemo(
  WidgetTester tester, {
  DemoRepository? repository,
  Size size = const Size(390, 844),
}) async {
  setSize(tester, size);
  await tester.pumpWidget(
    StudyDemoApp(repository: repository, skipSplash: true),
  );
  await tapText(tester, 'Khám phá bản minh họa');
}

void main() {
  testWidgets('Splash leads to clearly marked demo login', (tester) async {
    await tester.pumpWidget(const StudyDemoApp());
    expect(find.text('Không gian học tập · Bản minh họa'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('Khám phá bản minh họa'), findsOneWidget);
    expect(find.textContaining('Không nhập mật khẩu'), findsOneWidget);
  });

  testWidgets(
    'Auth validates input and registration only enters a local demo',
    (tester) async {
      final repository = DemoRepository();
      addTearDown(repository.dispose);
      setSize(tester, const Size(390, 844));
      await tester.pumpWidget(
        StudyDemoApp(repository: repository, skipSplash: true),
      );
      await tapText(tester, 'Xem luồng đăng nhập mẫu');
      expect(find.text('Vui lòng nhập email hợp lệ.'), findsOneWidget);
      await tapText(tester, 'Đăng ký');
      await tester.enterText(find.byType(TextFormField).at(0), 'An');
      await tester.enterText(
        find.byType(TextFormField).at(1),
        'an@example.com',
      );
      await tester.enterText(find.byType(TextFormField).at(2), 'demo123');
      await tapText(tester, 'Xem luồng đăng ký mẫu');
      expect(find.text('Chào An!'), findsOneWidget);
      expect(repository.displayName, 'An');
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Subjects support search, validation and a local empty subject', (
    tester,
  ) async {
    final repository = DemoRepository();
    addTearDown(repository.dispose);
    await openDemo(tester, repository: repository);
    await tester.tap(find.byIcon(Icons.menu_book_outlined).last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'không tồn tại');
    await tester.pumpAndSettle();
    expect(find.text('Không tìm thấy môn học'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '');
    await tapText(tester, 'Thêm môn học');
    await tapText(tester, 'Thêm vào phiên');
    expect(find.text('Vui lòng nhập tên môn học.'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField).first, 'Toán rời rạc');
    await tapText(tester, 'Thêm vào phiên');
    expect(repository.subjects.length, 4);
    await tapText(tester, 'Toán rời rạc');
    expect(find.text('Môn học chưa có tài liệu'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Document reading, scripted chat, quiz and history form a complete demo flow',
    (tester) async {
      final repository = DemoRepository();
      addTearDown(repository.dispose);
      await openDemo(tester, repository: repository);
      await tester.tap(find.byIcon(Icons.description_outlined).last);
      await tester.pumpAndSettle();
      await tapText(tester, 'Nhập môn mô hình quan hệ');
      await tapText(tester, 'Trang sau');
      expect(find.text('Trang 2/2'), findsOneWidget);
      await tapText(tester, 'Tóm tắt');
      expect(
        find.text('Bản tóm tắt soạn sẵn, chưa gọi API AI'),
        findsOneWidget,
      );
      await tapText(tester, 'Hỏi đáp');
      await tapText(tester, 'Thử hỏi: Khóa chính dùng để làm gì?');
      expect(
        find.text(repository.documents.first.sampleAnswer),
        findsOneWidget,
      );
      await tapText(tester, 'Trắc nghiệm');
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Nộp bài mẫu'),
            )
            .onPressed,
        isNull,
      );
      await tester.ensureVisible(find.byKey(const ValueKey('answer-0-0')));
      await tester.tap(find.byKey(const ValueKey('answer-0-0')));
      await tester.pump();
      await tester.ensureVisible(find.byKey(const ValueKey('answer-1-1')));
      await tester.tap(find.byKey(const ValueKey('answer-1-1')));
      await tester.pump();
      await tapText(tester, 'Nộp bài mẫu');
      expect(find.text('Kết quả bài mẫu: 2/2 câu đúng'), findsOneWidget);
      expect(
        repository.activities
            .where((a) => a.title == 'Hoàn thành bài luyện mẫu')
            .length,
        1,
      );
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.history).last);
      await tester.pumpAndSettle();
      expect(find.text('Hoàn thành bài luyện mẫu'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Upload preview never claims to upload a real PDF', (
    tester,
  ) async {
    await openDemo(tester);
    await tester.tap(find.byIcon(Icons.description_outlined).last);
    await tester.pumpAndSettle();
    await tapText(tester, 'Tải PDF');
    await tester.ensureVisible(find.byType(DropdownButtonFormField<String>));
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Nhập môn mô hình quan hệ').last);
    await tester.pumpAndSettle();
    await tapText(tester, 'Xem trước luồng tải mẫu');
    expect(
      find.textContaining('Chưa có file nào được tải lên.'),
      findsOneWidget,
    );
    await tapText(tester, 'Mở tài liệu mẫu');
    expect(
      find.text('Bản xem văn bản mẫu · Chưa phải trình đọc PDF'),
      findsOneWidget,
    );
  });

  testWidgets('Error, empty and loading scenarios recover without network', (
    tester,
  ) async {
    final repository = DemoRepository();
    addTearDown(repository.dispose);
    await openDemo(tester, repository: repository);
    repository.setViewState(DemoViewState.error);
    await tester.tap(find.byIcon(Icons.description_outlined).last);
    await tester.pumpAndSettle();
    expect(find.text('Chưa thể tải nội dung'), findsOneWidget);
    await tapText(tester, 'Thử lại');
    expect(find.text('Nhập môn mô hình quan hệ'), findsOneWidget);
    repository.setViewState(DemoViewState.empty);
    await tester.pump();
    expect(find.text('Chưa có dữ liệu'), findsOneWidget);
    repository.setViewState(DemoViewState.loading);
    await tester.pump();
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    repository.setViewState(DemoViewState.ready);
    await tester.pumpAndSettle();
  });

  testWidgets('Desktop navigation and logout reset the local session', (
    tester,
  ) async {
    final repository = DemoRepository();
    addTearDown(repository.dispose);
    await openDemo(tester, repository: repository, size: const Size(1280, 900));
    expect(find.byType(NavigationRail), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
    repository.addSubject('Môn tạm', '');
    await tester.tap(find.byIcon(Icons.person_outline));
    await tester.pumpAndSettle();
    await tapText(tester, 'Thoát phiên minh họa');
    expect(find.text('Khám phá bản minh họa'), findsOneWidget);
    expect(repository.subjects.length, 3);
    expect(repository.activities, isEmpty);
  });

  testWidgets(
    'Small phone and large text support auth, home, library and profile',
    (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = 1.5;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await openDemo(tester, size: const Size(320, 640));
      expect(tester.takeException(), isNull);
      for (final icon in [
        Icons.description_outlined,
        Icons.menu_book_outlined,
        Icons.person_outline,
      ]) {
        await tester.tap(find.byIcon(icon).last);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      }
    },
  );
}
