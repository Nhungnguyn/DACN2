import 'package:material_ui/material_ui.dart';

import '../../../shared/widgets/content_state.dart';
import '../../data/demo_repository.dart';
import '../../models/study_models.dart';
import '../../widgets/demo_widgets.dart';
import '../documents/document_page.dart';

class DemoSubjectsPage extends StatefulWidget {
  const DemoSubjectsPage({super.key, required this.repository});
  final DemoRepository repository;

  @override
  State<DemoSubjectsPage> createState() => _DemoSubjectsPageState();
}

class _DemoSubjectsPageState extends State<DemoSubjectsPage> {
  String _query = '';

  Future<void> _addSubject() async {
    final result = await showDialog<(String, String)>(
      context: context,
      builder: (_) => const _AddSubjectDialog(),
    );
    if (result != null && mounted) {
      widget.repository.addSubject(result.$1, result.$2);
    }
  }

  @override
  Widget build(BuildContext context) {
    final repository = widget.repository;
    final subjects = repository.subjects
        .where((s) => s.name.toLowerCase().contains(_query.toLowerCase()))
        .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeading(
          'Môn học của bạn',
          subtitle: '${repository.subjects.length} môn trong bộ dữ liệu mẫu',
          trailing: FilledButton.icon(
            onPressed: _addSubject,
            icon: const Icon(Icons.add),
            label: const Text('Thêm môn học'),
          ),
        ),
        TextField(
          decoration: const InputDecoration(
            hintText: 'Tìm môn học',
            prefixIcon: Icon(Icons.search),
            border: OutlineInputBorder(),
          ),
          onChanged: (v) => setState(() => _query = v),
        ),
        const SizedBox(height: 20),
        DemoState(
          state: repository.viewState,
          onRetry: () => repository.setViewState(DemoViewState.ready),
          child: subjects.isEmpty
              ? const ContentState.empty(
                  title: 'Không tìm thấy môn học',
                  message: 'Thử từ khóa khác hoặc thêm một môn học mẫu.',
                )
              : Column(
                  children: [
                    for (final subject in subjects)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Card(
                          child: ListTile(
                            contentPadding: const EdgeInsets.all(16),
                            leading: CircleAvatar(child: Text(subject.symbol)),
                            title: Text(
                              subject.name,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            subtitle: Text(
                              '${subject.description}\n${repository.documentsFor(subject.id).length} tài liệu mẫu',
                            ),
                            trailing: const Icon(Icons.chevron_right),
                            onTap: () => Navigator.push(
                              context,
                              MaterialPageRoute<void>(
                                builder: (_) => DemoSubjectDetail(
                                  subject: subject,
                                  repository: repository,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
        ),
      ],
    );
  }
}

class _AddSubjectDialog extends StatefulWidget {
  const _AddSubjectDialog();

  @override
  State<_AddSubjectDialog> createState() => _AddSubjectDialogState();
}

class _AddSubjectDialogState extends State<_AddSubjectDialog> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _description = TextEditingController();

  @override
  void dispose() {
    _name.dispose();
    _description.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Thêm môn học mẫu'),
    content: SizedBox(
      width: 420,
      child: SingleChildScrollView(
        child: Form(
          key: _form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Chỉ lưu trong phiên minh họa, không ghi dữ liệu lên máy chủ.',
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _name,
                maxLength: 60,
                decoration: const InputDecoration(labelText: 'Tên môn học'),
                validator: (v) => v == null || v.trim().isEmpty
                    ? 'Vui lòng nhập tên môn học.'
                    : null,
              ),
              TextFormField(
                controller: _description,
                maxLength: 160,
                maxLines: 3,
                decoration: const InputDecoration(labelText: 'Mô tả'),
              ),
            ],
          ),
        ),
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('Hủy'),
      ),
      FilledButton(
        onPressed: () {
          if (_form.currentState!.validate()) {
            Navigator.pop(context, (_name.text, _description.text));
          }
        },
        child: const Text('Thêm vào phiên'),
      ),
    ],
  );
}

class DemoSubjectDetail extends StatelessWidget {
  const DemoSubjectDetail({
    super.key,
    required this.subject,
    required this.repository,
  });
  final StudySubject subject;
  final DemoRepository repository;

  @override
  Widget build(BuildContext context) {
    final documents = repository.documentsFor(subject.id);
    return DemoPage(
      title: subject.name,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeading(
            subject.name,
            subtitle: subject.description.isEmpty
                ? 'Môn học thêm trong phiên'
                : subject.description,
          ),
          const Text(
            'Tài liệu môn học',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 16),
          if (documents.isEmpty)
            const ContentState.empty(
              title: 'Môn học chưa có tài liệu',
              message: 'Tải PDF thật sẽ được triển khai ở Giai đoạn 4.',
            ),
          for (final document in documents)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: DocumentTile(
                document: document,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute<void>(
                    builder: (_) => DemoDocumentPage(
                      document: document,
                      repository: repository,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
