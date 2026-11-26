import 'package:material_ui/material_ui.dart';

/// Các trạng thái dùng chung; không tạo dữ liệu hoặc yêu cầu mạng giả.
class ContentState extends StatelessWidget {
  const ContentState.empty({
    super.key,
    required this.title,
    required this.message,
    this.icon = Icons.folder_open_outlined,
  }) : loading = false,
       onRetry = null;

  const ContentState.loading({super.key})
    : title = 'Đang tải',
      message = 'Vui lòng chờ trong giây lát.',
      icon = Icons.hourglass_empty,
      loading = true,
      onRetry = null;

  const ContentState.error({
    super.key,
    required this.message,
    required this.onRetry,
  }) : title = 'Chưa thể tải nội dung',
       icon = Icons.cloud_off_outlined,
       loading = false;

  final String title;
  final String message;
  final IconData icon;
  final bool loading;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (loading)
                const CircularProgressIndicator()
              else
                Icon(icon, size: 48, color: theme.colorScheme.primary),
              const SizedBox(height: 20),
              Text(
                title,
                style: theme.textTheme.titleLarge,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              Text(
                message,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyLarge,
              ),
              if (onRetry != null) ...[
                const SizedBox(height: 20),
                FilledButton.icon(
                  onPressed: onRetry,
                  icon: const Icon(Icons.refresh),
                  label: const Text('Thử lại'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
