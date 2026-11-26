import 'package:material_ui/material_ui.dart';

import '../../../shared/widgets/content_state.dart';
import '../../data/demo_repository.dart';
import '../../widgets/demo_widgets.dart';

class DemoHistoryPage extends StatelessWidget {
  const DemoHistoryPage({super.key, required this.repository});
  final DemoRepository repository;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SectionHeading(
        'Nhìn lại hành trình',
        subtitle: 'Chỉ ghi thao tác bạn thực hiện trong phiên mẫu',
      ),
      if (repository.activities.isEmpty)
        const ContentState.empty(
          title: 'Chưa có hoạt động trong phiên',
          message: 'Thử xem tóm tắt, gửi câu hỏi hoặc hoàn thành bài luyện mẫu để xem lịch sử.',
          icon: Icons.history,
        ),
      for (final activity in repository.activities)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Card(
            child: ListTile(
              contentPadding: const EdgeInsets.all(20),
              leading: const Icon(Icons.history),
              title: Text(activity.title),
              subtitle: Text(
                '${activity.detail}\n${activity.createdAt.hour.toString().padLeft(2, '0')}:${activity.createdAt.minute.toString().padLeft(2, '0')} · Phiên hiện tại',
              ),
              isThreeLine: true,
            ),
          ),
        ),
    ],
  );
}
