import 'package:material_ui/material_ui.dart';

import '../../../shared/widgets/content_state.dart';
import '../../data/demo_repository.dart';
import '../../models/study_models.dart';
import '../../widgets/demo_widgets.dart';
import 'document_page.dart';

class DemoLibraryPage extends StatefulWidget {
  const DemoLibraryPage({super.key, required this.repository});
  final DemoRepository repository;

  @override
  State<DemoLibraryPage> createState() => _DemoLibraryPageState();
}

class _DemoLibraryPageState extends State<DemoLibraryPage> {
  String _query = '';
  String _subject = 'all';

  @override
  Widget build(BuildContext context) {
    final repository = widget.repository;
    final documents = repository.documents
        .where(
          (d) =>
              (_subject == 'all' || d.subjectId == _subject) &&
              d.title.toLowerCase().contains(_query.toLowerCase()),
        )
        .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeading(
          'Thư viện tài liệu',
          subtitle: 'Đọc, tóm tắt và luyện tập với nội dung mẫu',
          trailing: FilledButton.icon(
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute<void>(
                builder: (_) => DemoUploadPage(repository: repository),
              ),
            ),
            icon: const Icon(Icons.upload_file_outlined),
            label: const Text('Tải PDF'),
          ),
        ),
        TextField(
          decoration: const InputDecoration(
            hintText: 'Tìm tài liệu',
            prefixIcon: Icon(Icons.search),
            border: OutlineInputBorder(),
          ),
          onChanged: (v) => setState(() => _query = v),
        ),
        const SizedBox(height: 12),
        DropdownButton<String>(
          isExpanded: true,
          value: _subject,
          items: [
            const DropdownMenuItem(value: 'all', child: Text('Tất cả môn học')),
            for (final subject in repository.subjects)
              DropdownMenuItem(
                value: subject.id,
                child: Text(subject.name, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: (v) => setState(() => _subject = v ?? 'all'),
        ),
        const SizedBox(height: 20),
        DemoState(
          state: repository.viewState,
          onRetry: () => repository.setViewState(DemoViewState.ready),
          child: documents.isEmpty
              ? const ContentState.empty(
                  title: 'Không tìm thấy tài liệu',
                  message: 'Thử đổi từ khóa hoặc chọn một môn học khác.',
                )
              : Column(
                  children: [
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
        ),
      ],
    );
  }
}

class DemoUploadPage extends StatefulWidget {
  const DemoUploadPage({super.key, required this.repository});
  final DemoRepository repository;

  @override
  State<DemoUploadPage> createState() => _DemoUploadPageState();
}

class _DemoUploadPageState extends State<DemoUploadPage> {
  String? _documentId;
  bool _preview = false;

  @override
  Widget build(BuildContext context) => DemoPage(
    title: 'Tải tài liệu PDF',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeading(
          'Thêm tài liệu học tập',
          subtitle: 'Mô phỏng giao diện tải tài liệu',
        ),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(
              children: [
                Icon(
                  Icons.cloud_upload_outlined,
                  size: 52,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(height: 16),
                const Text(
                  'Tải file PDF thật sẽ có ở Giai đoạn 4.',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                const Text(
                  'Bước này không mở file trên máy, không gửi dữ liệu lên Storage. Chọn một nội dung mẫu để xem luồng tiếp theo.',
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),
        DropdownButtonFormField<String>(
          initialValue: _documentId,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'Chọn nội dung minh họa',
            border: OutlineInputBorder(),
          ),
          items: [
            for (final d in widget.repository.documents)
              DropdownMenuItem(
                value: d.id,
                child: Text(d.title, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: (v) => setState(() {
            _documentId = v;
            _preview = false;
          }),
        ),
        const SizedBox(height: 20),
        FilledButton(
          onPressed: _documentId == null
              ? null
              : () => setState(() => _preview = true),
          child: const Text('Xem trước luồng tải mẫu'),
        ),
        if (_preview) ...[
          const SizedBox(height: 24),
          const Text(
            'Đã chọn nội dung mẫu có sẵn. Chưa có file nào được tải lên.',
            style: TextStyle(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: () {
              final document = widget.repository.documents.firstWhere(
                (d) => d.id == _documentId,
              );
              Navigator.push(
                context,
                MaterialPageRoute<void>(
                  builder: (_) => DemoDocumentPage(
                    document: document,
                    repository: widget.repository,
                  ),
                ),
              );
            },
            child: const Text('Mở tài liệu mẫu'),
          ),
        ],
      ],
    ),
  );
}
