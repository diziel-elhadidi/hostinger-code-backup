import 'dart:async';

import 'package:flutter/material.dart';

import '../../theme/theme_mode_controller.dart';
import '../../ui/install_app.dart';
import '../auth_controller.dart';
import '../auth_repository.dart';
import '../google_signin.dart';
import 'google_button.dart';

/// الدخول بكود الإيميل: إيميل ← «ابعت الكود» ← ٦ أرقام ← داخل.
/// مفيش كلمة سر ومفيش تطبيق تحقق للعميل: الكود هو كل الحماية.
class EmailCodeLoginScreen extends StatefulWidget {
  const EmailCodeLoginScreen({super.key, required this.appTitle, required this.allowSignUp});

  final String appTitle;
  final bool allowSignUp;

  @override
  State<EmailCodeLoginScreen> createState() => _EmailCodeLoginScreenState();
}

class _EmailCodeLoginScreenState extends State<EmailCodeLoginScreen> {
  final _email = TextEditingController();
  final _code = TextEditingController();
  Timer? _timer;
  bool _busy = false;
  bool _codeSent = false;
  String _masked = '';
  String? _error;
  int _left = 0;

  @override
  void dispose() {
    _timer?.cancel();
    _email.dispose();
    _code.dispose();
    super.dispose();
  }

  void _countdown(int seconds) {
    _timer?.cancel();
    setState(() => _left = seconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      if (_left <= 1) {
        t.cancel();
        setState(() => _left = 0);
      } else {
        setState(() => _left -= 1);
      }
    });
  }

  Future<void> _send() async {
    final email = _email.text.trim();
    if (!email.contains('@') || !email.contains('.')) {
      setState(() => _error = 'اكتب إيميل صح، مثال: name@example.com');
      return;
    }
    final auth = AuthScope.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final sent = await auth.repository.requestEmailLoginCode(email);
      if (!mounted) return;
      setState(() {
        _codeSent = true;
        _masked = sent.maskedEmail;
      });
      _countdown(sent.cooldownSeconds);
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    final code = _code.text.trim();
    if (code.length < 6) {
      setState(() => _error = 'الكود ٦ أرقام');
      return;
    }
    final auth = AuthScope.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final account = await auth.repository.loginWithEmailCode(_email.text.trim(), code, auth.surface);
      auth.signedIn(account);
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _spinner() => const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5));

  @override
  Widget build(BuildContext context) {
    final auth = AuthScope.of(context);
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: const ThemeModeButton(),
                  ),
                  Text('ديزل', textAlign: TextAlign.center, style: theme.textTheme.displaySmall),
                  const SizedBox(height: 4),
                  Text(widget.appTitle, textAlign: TextAlign.center, style: theme.textTheme.titleMedium),
                  const SizedBox(height: 28),
                  GoogleSignInSection(onSignedIn: (account) => auth.signedIn(account)),
                  const SizedBox(height: 18),
                  const OrDivider(),
                  const SizedBox(height: 18),
                  if (!_codeSent) ...[
                    TextField(
                      controller: _email,
                      keyboardType: TextInputType.emailAddress,
                      textDirection: TextDirection.ltr,
                      autocorrect: false,
                      enableSuggestions: false,
                      autofillHints: const [AutofillHints.email],
                      decoration: const InputDecoration(labelText: 'الإيميل', hintText: 'name@example.com'),
                      onSubmitted: (_) {
                        if (!_busy) _send();
                      },
                    ),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: _busy ? null : _send,
                      child: _busy ? _spinner() : const Text('ابعت الكود'),
                    ),
                  ] else ...[
                    Text('الكود راح على $_masked', textAlign: TextAlign.center, style: theme.textTheme.bodyMedium),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _code,
                      autofocus: true,
                      keyboardType: TextInputType.number,
                      textDirection: TextDirection.ltr,
                      textAlign: TextAlign.center,
                      maxLength: 6,
                      autofillHints: const [AutofillHints.oneTimeCode],
                      decoration: const InputDecoration(labelText: 'الكود (٦ أرقام)', counterText: ''),
                      onSubmitted: (_) {
                        if (!_busy) _verify();
                      },
                    ),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: _busy ? null : _verify,
                      child: _busy ? _spinner() : const Text('دخول'),
                    ),
                    const SizedBox(height: 8),
                    TextButton(
                      onPressed: (_busy || _left > 0) ? null : _send,
                      child: Text(_left > 0 ? 'ابعت تاني بعد $_left ثانية' : 'ابعت الكود تاني'),
                    ),
                    TextButton(
                      onPressed: _busy
                          ? null
                          : () => setState(() {
                                _codeSent = false;
                                _code.clear();
                                _error = null;
                              }),
                      child: const Text('غيّر الإيميل'),
                    ),
                  ],
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: theme.colorScheme.error)),
                  ],
                  const SizedBox(height: 24),
                  if (widget.allowSignUp)
                    OutlinedButton(
                      onPressed: _busy
                          ? null
                          : () => Navigator.of(context).push(MaterialPageRoute<void>(
                                builder: (_) => AuthScope(
                                  controller: auth,
                                  child: EmailSignupScreen(appTitle: widget.appTitle),
                                ),
                              )),
                      child: const Text('حساب جديد'),
                    ),
                  const SizedBox(height: 20),
                  const InstallAppButton(),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// التسجيل: بيانات الحساب + إيميل إجباري، وبعدها كود على نفس الإيميل.
class EmailSignupScreen extends StatefulWidget {
  const EmailSignupScreen({super.key, required this.appTitle});

  final String appTitle;

  @override
  State<EmailSignupScreen> createState() => _EmailSignupScreenState();
}

class _EmailSignupScreenState extends State<EmailSignupScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _code = TextEditingController();
  Timer? _timer;
  String _clientClass = 'فرد';
  bool _busy = false;
  bool _googleBusy = false;
  bool _emailLocked = false;
  bool _codeSent = false;
  String _masked = '';
  String? _error;
  int _left = 0;

  late final GoogleAuthService _googleService = GoogleAuthService();

  /// «مش لازم تكتب، بتدوس على جوجل»: جوجل ترجّع الاسم والإيميل، والخانة
  /// بتتقفل على الإيميل ده والكود بيروح عليه.
  Future<void> _google() async {
    setState(() {
      _googleBusy = true;
      _error = null;
    });
    try {
      final google = await _googleService.signIn();
      if (!mounted) return;
      setState(() {
        final display = (google.displayName ?? '').trim();
        if (display.isNotEmpty) _name.text = display;
        _email.text = google.email;
        _emailLocked = true;
      });
    } on GoogleAuthCancelled {
      // قفل نافذة جوجل: مفيش حاجة نقولها.
    } on GoogleAuthNotConfigured catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } catch (e) {
      debugPrint('GoogleSignUp failed: $e');
      if (mounted) setState(() => _error = 'مش عارفين نكمل بجوجل دلوقتي. جرّب تاني أو اكتب الإيميل بنفسك.');
    } finally {
      if (mounted) setState(() => _googleBusy = false);
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _name.dispose();
    _phone.dispose();
    _email.dispose();
    _password.dispose();
    _code.dispose();
    super.dispose();
  }

  void _countdown(int seconds) {
    _timer?.cancel();
    setState(() => _left = seconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      if (_left <= 1) {
        t.cancel();
        setState(() => _left = 0);
      } else {
        setState(() => _left -= 1);
      }
    });
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final auth = AuthScope.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final sent = await auth.repository.signUpClient(
        name: _name.text,
        phone: _phone.text,
        password: _password.text,
        email: _email.text,
        clientClass: _clientClass,
      );
      if (!mounted) return;
      setState(() {
        _codeSent = true;
        _masked = sent.maskedEmail;
      });
      _countdown(sent.cooldownSeconds);
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    final code = _code.text.trim();
    if (code.length < 6) {
      setState(() => _error = 'الكود ٦ أرقام');
      return;
    }
    final auth = AuthScope.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final account = await auth.repository.verifySignupCode(email: _email.text.trim(), code: code, surface: auth.surface);
      auth.signedIn(account);
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resend() async {
    final auth = AuthScope.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final sent = await auth.repository.resendSignupCode(_email.text.trim());
      if (!mounted) return;
      setState(() => _masked = sent.maskedEmail);
      _countdown(sent.cooldownSeconds);
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _spinner() => const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5));

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('حساب جديد')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: _codeSent ? _codeStep(theme) : _formStep(theme),
            ),
          ),
        ),
      ),
    );
  }

  Widget _formStep(ThemeData theme) => Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            GoogleSignInButton(label: 'سجّل بحساب جوجل', onPressed: _google, busy: _googleBusy),
            const SizedBox(height: 12),
            const OrDivider(),
            const SizedBox(height: 16),
            TextFormField(
              controller: _name,
              textInputAction: TextInputAction.next,
              decoration: const InputDecoration(labelText: 'الاسم'),
              validator: (v) => (v == null || v.trim().length < 3) ? 'اكتب اسمك' : null,
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              textDirection: TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'رقم الموبايل', hintText: '01012345678'),
              validator: (v) => (v ?? '').replaceAll(RegExp(r'[^0-9]'), '').length < 10 ? 'اكتب رقم موبايل صح' : null,
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _email,
              enabled: !_emailLocked,
              keyboardType: TextInputType.emailAddress,
              textDirection: TextDirection.ltr,
              autocorrect: false,
              enableSuggestions: false,
              decoration: InputDecoration(
                labelText: 'الإيميل',
                hintText: 'name@example.com',
                helperText: _emailLocked ? 'الإيميل ده جاي من حساب جوجل' : null,
                suffixIcon: _emailLocked ? const Icon(Icons.lock_outline, size: 18) : null,
              ),
              validator: (v) {
                final email = (v ?? '').trim();
                if (!email.contains('@') || !email.contains('.')) return 'الإيميل إجباري، ومكتوب صح';
                return null;
              },
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _password,
              obscureText: true,
              decoration: const InputDecoration(
                labelText: 'كلمة السر (للدخول من موقع ديزل)',
                helperText: '٨ حروف أو أكتر — بتستخدمها لو دخلت من الموقع',
              ),
              validator: (v) => (v ?? '').length < 8 ? '٨ حروف على الأقل' : null,
            ),
            const SizedBox(height: 20),
            Text('نوع الحساب', style: theme.textTheme.bodySmall),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment<String>(value: 'فرد', label: Text('فرد')),
                ButtonSegment<String>(value: 'شركة', label: Text('شركة')),
              ],
              selected: {_clientClass},
              onSelectionChanged: (s) => setState(() => _clientClass = s.first),
            ),
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _busy ? null : _submit,
              child: _busy ? _spinner() : const Text('إنشاء الحساب'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: theme.colorScheme.error)),
            ],
          ],
        ),
      );

  Widget _codeStep(ThemeData theme) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('بعتنا كود على $_masked', textAlign: TextAlign.center, style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          Text('اكتب الـ٦ أرقام اللي في الإيميل عشان نفتح حسابك.', textAlign: TextAlign.center, style: theme.textTheme.bodySmall),
          const SizedBox(height: 20),
          TextField(
            controller: _code,
            autofocus: true,
            keyboardType: TextInputType.number,
            textDirection: TextDirection.ltr,
            textAlign: TextAlign.center,
            maxLength: 6,
            autofillHints: const [AutofillHints.oneTimeCode],
            decoration: const InputDecoration(labelText: 'الكود (٦ أرقام)', counterText: ''),
            onSubmitted: (_) {
              if (!_busy) _verify();
            },
          ),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _busy ? null : _verify,
            child: _busy ? _spinner() : const Text('تأكيد ودخول'),
          ),
          const SizedBox(height: 8),
          TextButton(
            onPressed: (_busy || _left > 0) ? null : _resend,
            child: Text(_left > 0 ? 'ابعت تاني بعد $_left ثانية' : 'ابعت الكود تاني'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: theme.colorScheme.error)),
          ],
        ],
      );
}
