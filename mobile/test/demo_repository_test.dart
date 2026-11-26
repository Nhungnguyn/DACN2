import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/demo/data/demo_repository.dart';

void main() {
  test(
    'Quiz validates answers and records scores from actual demo selections',
    () {
      final repository = DemoRepository();
      addTearDown(repository.dispose);
      final document = repository.documents.first;
      expect(repository.activities, isEmpty);
      expect(
        () => repository.submitQuiz(document, {0: 0}),
        throwsArgumentError,
      );
      expect(
        () => repository.submitQuiz(document, {0: -1, 1: 1}),
        throwsArgumentError,
      );
      expect(repository.activities, isEmpty);
      expect(repository.submitQuiz(document, {0: 0, 1: 1}), 2);
      expect(repository.activities.single.detail, contains('2/2'));
    },
  );

  test(
    'Scripted chat is scoped to the document and refuses unsupported prompts',
    () {
      final repository = DemoRepository();
      addTearDown(repository.dispose);
      final document = repository.documents.first;
      repository.sendQuestion(document, ' ');
      expect(repository.activities, isEmpty);
      repository.sendQuestion(document, document.suggestedQuestion);
      expect(
        repository.messagesFor(document.id).last.text,
        document.sampleAnswer,
      );
      repository.sendQuestion(document, 'Dự đoán nội dung ngoài tài liệu');
      expect(
        repository.messagesFor(document.id).last.text,
        contains('không tự suy đoán'),
      );
      expect(repository.messagesFor(repository.documents.last.id), isEmpty);
    },
  );

  test('Session reset discards local subjects and study history', () {
    final repository = DemoRepository();
    addTearDown(repository.dispose);
    repository.enterSession('  An  ');
    repository.addSubject('Môn mới', 'Thử nghiệm');
    repository.record('Thao tác mẫu', 'Nội dung');
    repository.resetSession();
    expect(repository.displayName, 'Bạn học');
    expect(repository.subjects.length, 3);
    expect(repository.activities, isEmpty);
    expect(() => repository.addSubject(' ', ''), throwsArgumentError);
  });
}
