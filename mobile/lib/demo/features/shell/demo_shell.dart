import 'package:material_ui/material_ui.dart';

import '../../data/demo_repository.dart';
import '../../widgets/demo_widgets.dart';
import '../documents/library_page.dart';
import '../history/history_page.dart';
import '../home/dashboard_page.dart';
import '../profile/profile_page.dart';
import '../subjects/subjects_page.dart';

class DemoShell extends StatefulWidget {
  const DemoShell({super.key, required this.repository, required this.onExit});
  final DemoRepository repository;
  final VoidCallback onExit;

  @override
  State<DemoShell> createState() => _DemoShellState();
}

class _DemoShellState extends State<DemoShell> {
  int _index = 0;
  static const _labels = [
    'Trang chủ',
    'Môn học',
    'Tài liệu',
    'Lịch sử',
    'Hồ sơ',
  ];
  static const _icons = [
    Icons.home_outlined,
    Icons.menu_book_outlined,
    Icons.description_outlined,
    Icons.history,
    Icons.person_outline,
  ];

  void _select(int index) => setState(() => _index = index);

  Widget _content() => switch (_index) {
    0 => DemoDashboardPage(repository: widget.repository, onSelect: _select),
    1 => DemoSubjectsPage(repository: widget.repository),
    2 => DemoLibraryPage(repository: widget.repository),
    3 => DemoHistoryPage(repository: widget.repository),
    _ => DemoProfilePage(repository: widget.repository, onExit: widget.onExit),
  };

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: widget.repository,
    builder: (context, _) => LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 840;
        return Scaffold(
          appBar: AppBar(
            title: const Text(
              'Tự Học AI',
              style: TextStyle(fontWeight: FontWeight.w800),
            ),
            actions: [
              Padding(
                padding: const EdgeInsets.only(right: 16),
                child: Center(
                  child: Text(
                    'BẢN MINH HỌA',
                    style: TextStyle(
                      fontSize: 11,
                      letterSpacing: 1,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                ),
              ),
            ],
          ),
          body: Column(
            children: [
              const DemoNotice(),
              Expanded(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (wide) ...[
                      NavigationRail(
                        extended: constraints.maxWidth >= 1100,
                        selectedIndex: _index,
                        onDestinationSelected: _select,
                        destinations: [
                          for (var i = 0; i < _labels.length; i++)
                            NavigationRailDestination(
                              icon: Icon(_icons[i]),
                              label: Text(_labels[i]),
                            ),
                        ],
                      ),
                      const VerticalDivider(width: 1),
                    ],
                    Expanded(
                      child: SafeArea(
                        child: SingleChildScrollView(
                          key: ValueKey('section-$_index'),
                          padding: EdgeInsets.all(wide ? 32 : 20),
                          child: Center(
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 1040),
                              child: _content(),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          bottomNavigationBar: wide
              ? null
              : NavigationBar(
                  selectedIndex: _index,
                  onDestinationSelected: _select,
                  labelBehavior: constraints.maxWidth < 400
                      ? NavigationDestinationLabelBehavior.onlyShowSelected
                      : NavigationDestinationLabelBehavior.alwaysShow,
                  destinations: [
                    for (var i = 0; i < _labels.length; i++)
                      NavigationDestination(
                        icon: Icon(_icons[i]),
                        label: _labels[i],
                      ),
                  ],
                ),
        );
      },
    ),
  );
}
