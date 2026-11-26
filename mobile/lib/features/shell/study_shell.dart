import 'package:material_ui/material_ui.dart';

import '../../shared/widgets/content_state.dart';
import '../home/home_page.dart';

class StudyShell extends StatefulWidget {
  const StudyShell({super.key});

  @override
  State<StudyShell> createState() => _StudyShellState();
}

class _StudyShellState extends State<StudyShell> {
  int _selectedIndex = 0;

  static const _labels = ['Trang chủ', 'Môn học', 'Tài liệu', 'Hồ sơ'];
  static const _icons = [
    Icons.home_outlined,
    Icons.menu_book_outlined,
    Icons.description_outlined,
    Icons.person_outline,
  ];

  void _select(int index) => setState(() => _selectedIndex = index);

  Widget _page() => switch (_selectedIndex) {
    0 => HomePage(onOpenSubjects: () => _select(1)),
    1 => const ContentState.empty(
      title: 'Chưa có môn học',
      message: 'Danh sách môn học sẽ được bổ sung trong các bước tiếp theo.',
      icon: Icons.menu_book_outlined,
    ),
    2 => const ContentState.empty(
      title: 'Chưa có tài liệu',
      message: 'Tài liệu PDF của bạn sẽ được sắp xếp theo môn học.',
      icon: Icons.description_outlined,
    ),
    _ => const ContentState.empty(
      title: 'Không gian cá nhân',
      message:
          'Tính năng tài khoản chưa được kết nối trong phiên bản khởi tạo.',
      icon: Icons.person_outline,
    ),
  };

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 840;
        return Scaffold(
          appBar: AppBar(
            title: const Text('Tự Học AI'),
            bottom: const PreferredSize(
              preferredSize: Size.fromHeight(1),
              child: Divider(height: 1),
            ),
          ),
          body: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (wide) ...[
                NavigationRail(
                  extended: constraints.maxWidth >= 1100,
                  selectedIndex: _selectedIndex,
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
                    padding: EdgeInsets.all(wide ? 32 : 20),
                    child: Align(
                      alignment: Alignment.topCenter,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 960),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              _labels[_selectedIndex],
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                            const SizedBox(height: 20),
                            _page(),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
          bottomNavigationBar: wide
              ? null
              : NavigationBar(
                  selectedIndex: _selectedIndex,
                  onDestinationSelected: _select,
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
    );
  }
}
