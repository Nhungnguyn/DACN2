import 'package:material_ui/material_ui.dart';

import '../../data/demo_repository.dart';
import '../../models/study_models.dart';
import '../../widgets/demo_widgets.dart';

class DemoDocumentPage extends StatefulWidget {
  const DemoDocumentPage({
    super.key,
    required this.document,
    required this.repository,
  });
  final StudyDocument document;
  final DemoRepository repository;

  @override
  State<DemoDocumentPage> createState() => _DemoDocumentPageState();
}

class _DemoDocumentPageState extends State<DemoDocumentPage> {
  final _question = TextEditingController();
  final Map<int, int> _answers = {};
  int _tab = 0;
  int _pageIndex = 0;
  int? _score;

  @override
  void dispose() {
    _question.dispose();
    super.dispose();
  }

  void _send([String? text]) {
    final value = text ?? _question.text;
    if (value.trim().isEmpty) return;
    widget.repository.sendQuestion(widget.document, value);
    _question.clear();
    setState(() {});
  }

  Widget _reader() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text(
        'Bản xem văn bản mẫu · Chưa phải trình đọc PDF',
        style: TextStyle(fontWeight: FontWeight.w600),
      ),
      const SizedBox(height: 16),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: SelectableText(
            widget.document.pages[_pageIndex],
            style: const TextStyle(fontSize: 17, height: 1.9),
          ),
        ),
      ),
      const SizedBox(height: 16),
      Wrap(
        spacing: 16,
        runSpacing: 12,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          OutlinedButton.icon(
            onPressed: _pageIndex > 0
                ? () => setState(() => _pageIndex--)
                : null,
            icon: const Icon(Icons.chevron_left),
            label: const Text('Trang trước'),
          ),
          Text('Trang ${_pageIndex + 1}/${widget.document.pages.length}'),
          OutlinedButton.icon(
            onPressed: _pageIndex < widget.document.pages.length - 1
                ? () => setState(() => _pageIndex++)
                : null,
            icon: const Icon(Icons.chevron_right),
            label: const Text('Trang sau'),
          ),
        ],
      ),
    ],
  );

  Widget _summary() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SectionHeading(
        'Nắm ý chính',
        subtitle: 'Bản tóm tắt soạn sẵn, chưa gọi API AI',
      ),
      for (var i = 0; i < widget.document.summary.length; i++)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${i + 1}'.padLeft(2, '0'),
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.primary,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Text(
                      widget.document.summary[i],
                      style: const TextStyle(fontSize: 16, height: 1.6),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
    ],
  );

  Widget _chat() {
    final messages = widget.repository.messagesFor(widget.document.id);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeading(
          'Cùng tìm hiểu tài liệu',
          subtitle: 'Phản hồi theo kịch bản mẫu, không có AI thật',
        ),
        OutlinedButton(
          onPressed: () => _send(widget.document.suggestedQuestion),
          child: Text('Thử hỏi: ${widget.document.suggestedQuestion}'),
        ),
        const SizedBox(height: 16),
        if (messages.isEmpty)
          const Padding(
            padding: EdgeInsets.all(20),
            child: Text(
              'Chọn câu hỏi gợi ý hoặc nhập câu hỏi để xem luồng hội thoại minh họa.',
            ),
          ),
        for (final message in messages)
          Align(
            alignment: message.isStudent
                ? Alignment.centerRight
                : Alignment.centerLeft,
            child: Container(
              constraints: const BoxConstraints(maxWidth: 680),
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: message.isStudent
                    ? Theme.of(context).colorScheme.primaryContainer
                    : Theme.of(context).colorScheme.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(18),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    message.isStudent
                        ? 'Bạn · phiên mẫu'
                        : 'Trợ lý · phản hồi mẫu',
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 12,
                    ),
                  ),
                  const SizedBox(height: 6),
                  SelectableText(message.text),
                ],
              ),
            ),
          ),
        const SizedBox(height: 12),
        TextField(
          controller: _question,
          minLines: 1,
          maxLines: 4,
          maxLength: 500,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(
            labelText: 'Câu hỏi về tài liệu mẫu',
            border: OutlineInputBorder(),
          ),
        ),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton.icon(
            onPressed: _question.text.trim().isEmpty ? null : () => _send(),
            icon: const Icon(Icons.send_outlined),
            label: const Text('Gửi câu hỏi mẫu'),
          ),
        ),
      ],
    );
  }

  Widget _quiz() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SectionHeading(
        'Kiểm tra điều vừa học',
        subtitle: 'Câu hỏi soạn sẵn · Chấm điểm trong phiên',
      ),
      if (_score != null) ...[
        Card(
          color: Theme.of(context).colorScheme.primaryContainer,
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(
              'Kết quả bài mẫu: $_score/${widget.document.questions.length} câu đúng',
              style: Theme.of(context).textTheme.titleLarge,
            ),
          ),
        ),
        const SizedBox(height: 20),
      ],
      for (var i = 0; i < widget.document.questions.length; i++)
        Padding(
          padding: const EdgeInsets.only(bottom: 20),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Câu ${i + 1}. ${widget.document.questions[i].prompt}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 17,
                    ),
                  ),
                  const SizedBox(height: 12),
                  for (
                    var j = 0;
                    j < widget.document.questions[i].options.length;
                    j++
                  )
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: OutlinedButton(
                        key: ValueKey('answer-$i-$j'),
                        style: OutlinedButton.styleFrom(
                          alignment: Alignment.centerLeft,
                          padding: const EdgeInsets.all(16),
                          backgroundColor: _answers[i] == j
                              ? Theme.of(context).colorScheme.primaryContainer
                              : null,
                        ),
                        onPressed: _score == null
                            ? () => setState(() => _answers[i] = j)
                            : null,
                        child: Row(
                          children: [
                            Icon(
                              _answers[i] == j
                                  ? Icons.radio_button_checked
                                  : Icons.radio_button_unchecked,
                              size: 20,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                widget.document.questions[i].options[j],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (_score != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(
                        'Đáp án: ${widget.document.questions[i].options[widget.document.questions[i].correctIndex]}\n${widget.document.questions[i].explanation}',
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      if (_score == null) ...[
        Text(
          'Đã chọn ${_answers.length}/${widget.document.questions.length} câu.',
        ),
        const SizedBox(height: 12),
        FilledButton(
          onPressed: _answers.length == widget.document.questions.length
              ? () => setState(
                  () => _score = widget.repository.submitQuiz(
                    widget.document,
                    _answers,
                  ),
                )
              : null,
          child: const Text('Nộp bài mẫu'),
        ),
      ] else
        OutlinedButton(
          onPressed: () => setState(() {
            _answers.clear();
            _score = null;
          }),
          child: const Text('Làm lại bài mẫu'),
        ),
    ],
  );

  @override
  Widget build(BuildContext context) => DemoPage(
    title: 'Không gian tài liệu',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeading(widget.document.title),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (var i = 0; i < 4; i++)
              ChoiceChip(
                label: Text(
                  const ['Đọc', 'Tóm tắt', 'Hỏi đáp', 'Trắc nghiệm'][i],
                ),
                selected: _tab == i,
                onSelected: (_) {
                  if (i == 1 && _tab != 1) {
                    widget.repository.record(
                      'Xem tóm tắt mẫu',
                      widget.document.title,
                    );
                  }
                  setState(() => _tab = i);
                },
              ),
          ],
        ),
        const SizedBox(height: 24),
        switch (_tab) {
          0 => _reader(),
          1 => _summary(),
          2 => _chat(),
          _ => _quiz(),
        },
      ],
    ),
  );
}
