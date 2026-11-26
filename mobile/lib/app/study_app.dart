import 'package:material_ui/material_ui.dart';

import '../core/theme/app_theme.dart';
import '../features/shell/study_shell.dart';

class StudyApp extends StatelessWidget {
  const StudyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Tự Học AI',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      home: const StudyShell(),
    );
  }
}
