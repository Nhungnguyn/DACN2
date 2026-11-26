import 'package:material_ui/material_ui.dart';

import '../../widgets/demo_widgets.dart';

class DemoAuthPage extends StatefulWidget {
  const DemoAuthPage({super.key, required this.onEnter});
  final ValueChanged<String> onEnter;

  @override
  State<DemoAuthPage> createState() => _DemoAuthPageState();
}

class _DemoAuthPageState extends State<DemoAuthPage> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _register = false;
  bool _obscure = true;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  void _submit() {
    if (!_form.currentState!.validate()) return;
    // Không lưu, gửi hoặc xác thực mật khẩu. Chỉ minh họa validation UI.
    final name = _register ? _name.text : 'Bạn học';
    _password.clear();
    widget.onEnter(name);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            const DemoNotice(),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(24),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 460),
                    child: Form(
                      key: _form,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const SizedBox(height: 28),
                          Icon(
                            Icons.auto_stories_rounded,
                            size: 52,
                            color: theme.colorScheme.primary,
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'Tự Học AI',
                            textAlign: TextAlign.center,
                            style: theme.textTheme.headlineMedium?.copyWith(
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 8),
                          const Text(
                            'Hiểu sâu hơn, từng trang một.',
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 28),
                          SegmentedButton<bool>(
                            segments: const [
                              ButtonSegment(
                                value: false,
                                label: Text('Đăng nhập'),
                              ),
                              ButtonSegment(
                                value: true,
                                label: Text('Đăng ký'),
                              ),
                            ],
                            selected: {_register},
                            onSelectionChanged: (values) => setState(() {
                              _register = values.first;
                              _form.currentState?.reset();
                              _password.clear();
                            }),
                          ),
                          const SizedBox(height: 24),
                          const Text(
                            'Biểu mẫu minh họa, chưa tạo hoặc đăng nhập tài khoản thật. Không nhập mật khẩu đang sử dụng của bạn.',
                          ),
                          const SizedBox(height: 20),
                          if (_register) ...[
                            TextFormField(
                              controller: _name,
                              maxLength: 60,
                              decoration: const InputDecoration(
                                labelText: 'Tên hiển thị',
                                border: OutlineInputBorder(),
                              ),
                              validator: (v) => v == null || v.trim().isEmpty
                                  ? 'Vui lòng nhập tên hiển thị.'
                                  : null,
                            ),
                            const SizedBox(height: 16),
                          ],
                          TextFormField(
                            controller: _email,
                            keyboardType: TextInputType.emailAddress,
                            decoration: const InputDecoration(
                              labelText: 'Email minh họa',
                              hintText: 'banhoc@example.com',
                              border: OutlineInputBorder(),
                            ),
                            validator: (v) =>
                                v != null &&
                                    RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
                                        .hasMatch(v.trim())
                                ? null
                                : 'Vui lòng nhập email hợp lệ.',
                          ),
                          const SizedBox(height: 16),
                          TextFormField(
                            controller: _password,
                            obscureText: _obscure,
                            enableSuggestions: false,
                            autocorrect: false,
                            decoration: InputDecoration(
                              labelText: 'Mật khẩu minh họa',
                              border: const OutlineInputBorder(),
                              suffixIcon: IconButton(
                                tooltip: _obscure
                                    ? 'Hiện mật khẩu'
                                    : 'Ẩn mật khẩu',
                                onPressed: () =>
                                    setState(() => _obscure = !_obscure),
                                icon: Icon(
                                  _obscure
                                      ? Icons.visibility_outlined
                                      : Icons.visibility_off_outlined,
                                ),
                              ),
                            ),
                            validator: (v) => v != null && v.length >= 6
                                ? null
                                : 'Nhập ít nhất 6 ký tự minh họa.',
                          ),
                          const SizedBox(height: 20),
                          FilledButton(
                            onPressed: _submit,
                            child: Text(
                              _register
                                  ? 'Xem luồng đăng ký mẫu'
                                  : 'Xem luồng đăng nhập mẫu',
                            ),
                          ),
                          const SizedBox(height: 12),
                          OutlinedButton.icon(
                            onPressed: () {
                              _password.clear();
                              widget.onEnter('Bạn học');
                            },
                            icon: const Icon(Icons.explore_outlined),
                            label: const Text('Khám phá bản minh họa'),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
