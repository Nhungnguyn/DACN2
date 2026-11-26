import 'package:material_ui/material_ui.dart';

import '../../shared/widgets/content_state.dart';
import '../models/study_models.dart';

class DemoNotice extends StatelessWidget {
  const DemoNotice({super.key});

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
    color: const Color(0xFFFFF0CF),
    child: const Text(
      'DỮ LIỆU MẪU · Chỉ lưu trong phiên · Chưa kết nối Firebase / AI',
      style: TextStyle(fontSize: 12, color: Color(0xFF62491A)),
      textAlign: TextAlign.center,
    ),
  );
}

class DemoPage extends StatelessWidget {
  const DemoPage({
    super.key,
    required this.title,
    required this.child,
    this.actions,
  });
  final String title;
  final Widget child;
  final List<Widget>? actions;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(title), actions: actions),
    body: Column(
      children: [
        const DemoNotice(),
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1040),
                child: child,
              ),
            ),
          ),
        ),
      ],
    ),
  );
}

class SectionHeading extends StatelessWidget {
  const SectionHeading(this.title, {super.key, this.subtitle, this.trailing});
  final String title;
  final String? subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 20),
    child: Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 16,
      runSpacing: 12,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: Theme.of(context).textTheme.headlineSmall
                  ?.copyWith(fontWeight: FontWeight.w700),
            ),
            if (subtitle != null) ...[
              const SizedBox(height: 6),
              Text(subtitle!, style: Theme.of(context).textTheme.bodyMedium),
            ],
          ],
        ),
        ?trailing,
      ],
    ),
  );
}

class DemoState extends StatelessWidget {
  const DemoState({
    super.key,
    required this.state,
    required this.onRetry,
    required this.child,
  });
  final DemoViewState state;
  final VoidCallback onRetry;
  final Widget child;

  @override
  Widget build(BuildContext context) => switch (state) {
    DemoViewState.ready => child,
    DemoViewState.empty => const ContentState.empty(
      title: 'Chưa có dữ liệu',
      message: 'Trạng thái trống đang được mô phỏng. Đổi về Bình thường trong Hồ sơ để xem dữ liệu mẫu.',
    ),
    DemoViewState.error => ContentState.error(
      message:
          'Lỗi tải dữ liệu đang được mô phỏng, không phải lỗi dịch vụ thật.',
      onRetry: onRetry,
    ),
    DemoViewState.loading => const ContentState.loading(),
  };
}

class DocumentTile extends StatelessWidget {
  const DocumentTile({super.key, required this.document, required this.onTap});
  final StudyDocument document;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Card(
    child: ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
      leading: const Icon(Icons.picture_as_pdf_outlined),
      title: Text(document.title),
      subtitle: Text(
        '${document.pages.length} trang nội dung mẫu · Chưa phải PDF thật',
      ),
      trailing: const Icon(Icons.chevron_right),
      onTap: onTap,
    ),
  );
}
