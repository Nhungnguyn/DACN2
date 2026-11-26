import 'package:material_ui/material_ui.dart';

import '../../shared/widgets/content_state.dart';

class HomePage extends StatelessWidget {
  const HomePage({super.key, required this.onOpenSubjects});

  final VoidCallback onOpenSubjects;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(28),
          decoration: BoxDecoration(
            color: theme.colorScheme.primaryContainer,
            borderRadius: BorderRadius.circular(24),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.auto_stories_outlined,
                size: 36,
                color: theme.colorScheme.onPrimaryContainer,
              ),
              const SizedBox(height: 20),
              Text(
                'Học theo cách của bạn',
                style: theme.textTheme.headlineMedium?.copyWith(
                  color: theme.colorScheme.onPrimaryContainer,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Một không gian dành cho môn học, tài liệu và hành trình tự học.',
                style: theme.textTheme.bodyLarge?.copyWith(
                  color: theme.colorScheme.onPrimaryContainer,
                ),
              ),
              const SizedBox(height: 24),
              FilledButton.icon(
                onPressed: onOpenSubjects,
                icon: const Icon(Icons.arrow_forward),
                label: const Text('Xem môn học'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 28),
        Text('Không gian học tập', style: theme.textTheme.titleLarge),
        const SizedBox(height: 12),
        const Card(
          child: ContentState.empty(
            title: 'Bắt đầu một hành trình mới',
            message: 'Chưa có nội dung học tập. Môn học và tài liệu của bạn sẽ xuất hiện tại đây.',
            icon: Icons.school_outlined,
          ),
        ),
      ],
    );
  }
}
