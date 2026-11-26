enum DemoViewState { ready, empty, error, loading }

class StudySubject {
  const StudySubject({
    required this.id,
    required this.name,
    required this.description,
    required this.symbol,
  });
  final String id;
  final String name;
  final String description;
  final String symbol;
}

class QuizQuestion {
  const QuizQuestion({
    required this.prompt,
    required this.options,
    required this.correctIndex,
    required this.explanation,
  });
  final String prompt;
  final List<String> options;
  final int correctIndex;
  final String explanation;
}

class StudyDocument {
  const StudyDocument({
    required this.id,
    required this.subjectId,
    required this.title,
    required this.pages,
    required this.summary,
    required this.suggestedQuestion,
    required this.sampleAnswer,
    required this.questions,
  });
  final String id;
  final String subjectId;
  final String title;
  final List<String> pages;
  final List<String> summary;
  final String suggestedQuestion;
  final String sampleAnswer;
  final List<QuizQuestion> questions;
}

class StudyActivity {
  const StudyActivity({
    required this.title,
    required this.detail,
    required this.createdAt,
  });
  final String title;
  final String detail;
  final DateTime createdAt;
}

class StudyMessage {
  const StudyMessage({required this.text, required this.isStudent});
  final String text;
  final bool isStudent;
}
