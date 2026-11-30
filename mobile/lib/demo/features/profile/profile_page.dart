import 'package:material_ui/material_ui.dart';

import '../../data/demo_repository.dart';
import '../../models/study_models.dart';
import '../../widgets/demo_widgets.dart';

class DemoProfilePage extends StatelessWidget {
  const DemoProfilePage({
    super.key,
    required this.repository,
    required this.onExit,
  });
  final DemoRepository repository;
  final VoidCallback onExit;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SectionHeading(
        'Góc học tập của bạn',
        subtitle: 'Hồ sơ trong phiên minh họa',
      ),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const CircleAvatar(
                radius: 30,
                child: Icon(Icons.person_outline, size: 32),
              ),
              const SizedBox(height: 16),
              Text(
                repository.displayName,
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 8),
              const Text(
                'Chưa đăng nhập tài khoản thật. Dữ liệu chỉ tồn tại trong bộ nhớ và được đặt lại khi tải lại ứng dụng hoặc thoát phiên.',
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 24),
      const SectionHeading('Thử trạng thái giao diện'),
      const Text(
        'Áp dụng cho danh sách môn học và tài liệu. Đây là thao tác mô phỏng UI; không tạo lỗi hoặc gọi mạng thật.',
      ),
      const SizedBox(height: 12),
      DropdownButtonFormField<DemoViewState>(
        isExpanded: true,
        initialValue: repository.viewState,
        decoration: const InputDecoration(
          labelText: 'Trạng thái mô phỏng',
          border: OutlineInputBorder(),
        ),
        items: [
          for (final entry in const {
            DemoViewState.ready: 'Bình thường',
            DemoViewState.empty: 'Trống',
            DemoViewState.error: 'Lỗi',
            DemoViewState.loading: 'Đang tải',
          }.entries)
            DropdownMenuItem(value: entry.key, child: Text(entry.value)),
        ],
        onChanged: (v) {
          if (v != null) repository.setViewState(v);
        },
      ),
      const SizedBox(height: 12),
      const Text(
        'Khi chọn Đang tải, chuyển lại Hồ sơ và chọn Bình thường để dừng mô phỏng.',
      ),
      const SizedBox(height: 28),
      OutlinedButton.icon(
        onPressed: onExit,
        icon: const Icon(Icons.logout),
        label: const Text('Thoát phiên minh họa'),
      ),
    ],
  );
}
