import 'package:flutter/foundation.dart';

import '../models/study_models.dart';
import 'demo_fixtures.dart';

/// Chỉ lưu trong RAM; không có xác thực, mạng hoặc lưu file ở Giai đoạn 2.
class DemoRepository extends ChangeNotifier {
  final List<StudySubject> _subjects = [...demoSubjects];
  final List<StudyActivity> _activities = [];
  final Map<String, List<StudyMessage>> _messages = {};
  DemoViewState viewState = DemoViewState.ready;
  String displayName = 'Bạn học';

  List<StudySubject> get subjects => List.unmodifiable(_subjects);
  List<StudyDocument> get documents => List.unmodifiable(demoDocuments);
  List<StudyActivity> get activities => List.unmodifiable(_activities);
  List<StudyDocument> documentsFor(String subjectId) =>
      documents.where((d) => d.subjectId == subjectId).toList();
  List<StudyMessage> messagesFor(String documentId) =>
      List.unmodifiable(_messages[documentId] ?? const []);

  void setViewState(DemoViewState state) {
    viewState = state;
    notifyListeners();
  }

  void enterSession(String name) {
    displayName = name.trim().isEmpty ? 'Bạn học' : name.trim();
    notifyListeners();
  }

  void resetSession() {
    _subjects
      ..clear()
      ..addAll(demoSubjects);
    _activities.clear();
    _messages.clear();
    viewState = DemoViewState.ready;
    displayName = 'Bạn học';
    notifyListeners();
  }

  void addSubject(String name, String description) {
    if (name.trim().isEmpty) {
      throw ArgumentError('Tên môn học không được trống.');
    }
    _subjects.add(
      StudySubject(
        id: 'local-${_subjects.length}',
        name: name.trim(),
        description: description.trim(),
        symbol: '${_subjects.length + 1}'.padLeft(2, '0'),
      ),
    );
    notifyListeners();
  }

  void record(String title, String detail) {
    _activities.insert(
      0,
      StudyActivity(title: title, detail: detail, createdAt: DateTime.now()),
    );
    notifyListeners();
  }

  void sendQuestion(StudyDocument document, String text) {
    final cleaned = text.trim();
    if (cleaned.isEmpty) return;
    final reply =
        cleaned.toLowerCase() == document.suggestedQuestion.toLowerCase()
        ? document.sampleAnswer
        : 'Đây là chat minh họa, chưa kết nối AI. Chưa có phản hồi soạn sẵn cho câu hỏi này. Hãy thử câu hỏi gợi ý; ứng dụng không tự suy đoán nội dung tài liệu.';
    final messages = _messages.putIfAbsent(document.id, () => []);
    messages.addAll([
      StudyMessage(text: cleaned, isStudent: true),
      StudyMessage(text: reply, isStudent: false),
    ]);
    record('Hỏi đáp minh họa', '${document.title}: $cleaned');
  }

  int submitQuiz(StudyDocument document, Map<int, int> answers) {
    if (answers.length != document.questions.length ||
        List.generate(document.questions.length, (i) => i).any(
          (i) =>
              !answers.containsKey(i) ||
              answers[i]! < 0 ||
              answers[i]! >= document.questions[i].options.length,
        )) {
      throw ArgumentError('Cần trả lời đầy đủ các câu hỏi hợp lệ.');
    }
    var score = 0;
    for (var i = 0; i < document.questions.length; i++) {
      if (answers[i] == document.questions[i].correctIndex) score++;
    }
    record(
      'Hoàn thành bài luyện mẫu',
      '${document.title}: $score/${document.questions.length} câu đúng',
    );
    return score;
  }
}
