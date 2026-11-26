import 'package:material_ui/material_ui.dart';

import '../../data/demo_repository.dart';
import '../../widgets/demo_widgets.dart';
import '../documents/document_page.dart';

class DemoDashboardPage extends StatelessWidget {
  const DemoDashboardPage({
    super.key,
    required this.repository,
    required this.onSelect,
  });
  final DemoRepository repository;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      SectionHeading(
        'Chào ${repository.displayName}!',
        subtitle: 'Hôm nay, bạn muốn khám phá điều gì?',
      ),
      Container(
        padding: const EdgeInsets.all(28),
        decoration: BoxDecoration(
          color: const Color(0xFF173F35),
          borderRadius: BorderRadius.circular(24),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'KHÔNG GIAN TỰ HỌC',
              style: TextStyle(
                color: Color(0xFFD7E8B4),
                fontSize: 12,
                letterSpacing: 2,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 20),
            const Text(
              'Từng trang tài liệu.\nThêm một bước tiến.',
              style: TextStyle(
                color: Colors.white,
                fontSize: 32,
                height: 1.2,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 16),
            const Text(
              'Sắp xếp kiến thức, tìm ý chính và thử sức với những câu hỏi ôn tập.',
              style: TextStyle(
                color: Color(0xFFE1EAE5),
                fontSize: 16,
                height: 1.6,
              ),
            ),
            const SizedBox(height: 24),
            FilledButton.tonalIcon(
              onPressed: () => onSelect(1),
              icon: const Icon(Icons.arrow_forward),
              label: const Text('Khám phá môn học'),
            ),
          ],
        ),
      ),
      const SizedBox(height: 24),
      LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth < 600
              ? constraints.maxWidth
              : (constraints.maxWidth - 24) / 3;
          return Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              for (final item in [
                (
                  '${repository.subjects.length}',
                  'Môn học mẫu',
                  Icons.menu_book_outlined,
                  1,
                ),
                (
                  '${repository.documents.length}',
                  'Tài liệu mẫu',
                  Icons.description_outlined,
                  2,
                ),
                (
                  '${repository.activities.length}',
                  'Hoạt động trong phiên',
                  Icons.history,
                  3,
                ),
              ])
                SizedBox(
                  width: width,
                  child: Card(
                    child: InkWell(
                      borderRadius: BorderRadius.circular(20),
                      onTap: () => onSelect(item.$4),
                      child: Padding(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(
                              item.$3,
                              color: Theme.of(context).colorScheme.primary,
                            ),
                            const SizedBox(height: 12),
                            Text(
                              item.$1,
                              style: Theme.of(context).textTheme.headlineMedium,
                            ),
                            Text(item.$2),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
      const SizedBox(height: 28),
      SectionHeading(
        'Bắt đầu từ một tài liệu',
        trailing: TextButton(
          onPressed: () => onSelect(2),
          child: const Text('Xem thư viện'),
        ),
      ),
      for (final document in repository.documents.take(2))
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
  );
}
