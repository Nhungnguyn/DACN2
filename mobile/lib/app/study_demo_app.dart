import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../core/theme/app_theme.dart';
import '../demo/data/demo_repository.dart';
import '../demo/features/auth/auth_page.dart';
import '../demo/features/shell/demo_shell.dart';

class StudyDemoApp extends StatefulWidget {
  const StudyDemoApp({super.key, this.repository, this.skipSplash = false});
  final DemoRepository? repository;
  final bool skipSplash;

  @override
  State<StudyDemoApp> createState() => _StudyDemoAppState();
}

class _StudyDemoAppState extends State<StudyDemoApp> {
  late final DemoRepository _repository;
  Timer? _timer;
  late bool _splash;
  bool _entered = false;

  @override
  void initState() {
    super.initState();
    _repository = widget.repository ?? DemoRepository();
    _splash = !widget.skipSplash;
    if (_splash) {
      _timer = Timer(const Duration(milliseconds: 450), () {
        if (mounted) setState(() => _splash = false);
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    if (widget.repository == null) _repository.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Tự Học AI · Minh họa',
    debugShowCheckedModeBanner: false,
    theme: AppTheme.light,
    home: _splash
        ? const Scaffold(
            body: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.auto_stories_rounded,
                    size: 64,
                    color: Color(0xFF256B59),
                  ),
                  SizedBox(height: 20),
                  Text(
                    'Tự Học AI',
                    style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800),
                  ),
                  SizedBox(height: 8),
                  Text('Không gian học tập · Bản minh họa'),
                ],
              ),
            ),
          )
        : _entered
        ? DemoShell(
            repository: _repository,
            onExit: () {
              _repository.resetSession();
              setState(() => _entered = false);
            },
          )
        : DemoAuthPage(
            onEnter: (name) {
              _repository.enterSession(name);
              setState(() => _entered = true);
            },
          ),
  );
}
