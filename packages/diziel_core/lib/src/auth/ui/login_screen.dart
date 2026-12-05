import 'package:flutter/material.dart';

import '../../models/account.dart';
import '../../validation/egypt.dart';
import '../biometric.dart';
import '../../widgets/common.dart';
import '../auth_controller.dart';
import '../auth_repository.dart';
import 'google_button.dart';
import 'register_screen.dart';
import 'reset_password_screen.dart';

/// Sign in with mobile + password (spec §53.1). OTP is for registration,
/// recovery and sensitive actions, not a replacement for the password.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.appTitle, required this.allowSignUp});

  final String appTitle;

  /// Staff accounts are added by the admin only, so the staff app hides sign-up.
  final bool allowSignUp;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  bool _obscure = true;
  bool _biometricReady = false;
  BiometricLogin? _biometric;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_biometric != null) return;
    _biometric = BiometricLogin(AuthScope.of(context).surface);
    _biometric!.isEnabled().then((on) {
      if (!mounted || !on) return;
      setState(() => _biometricReady = true);
      _biometricLogin();
    });
  }

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _biometricLogin() async {
    final auth = AuthScope.of(context);
    final token = await _biometric!.unlock();
    if (token == null || !mounted) return;
    setState(() => _busy = true);
    try {
      auth.signedIn(await auth.repository.loginWithDeviceToken(token, auth.surface));
    } on AuthException catch (e) {
      await _biometric!.disable();
      if (mounted) {
        setState(() => _biometricReady = false);
        showError(context, e.messageAr);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// After a password sign-in, offer fingerprint/face for next time.
  Future<void> _offerBiometric(AuthController auth, UserAccount account) async {
    final bio = _biometric!;
    if (await bio.isEnabled() || !await bio.isAvailable() || !mounted) return;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.fingerprint, size: 48),
        title: const Text('تدخل بالبصمة أو الوش المرة الجاية؟'),
        content: const Text('أسرع من كلمة السر، وكلمة السر مش بتتحفظ على الموبايل.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('مش دلوقتي')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('فعّل')),
        ],
      ),
    );
    if (yes == true) await bio.enable(await auth.repository.issueDeviceToken(account));
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final auth = AuthScope.of(context);
    setState(() => _busy = true);
    try {
      final account = await auth.repository.login(_phone.text, _password.text, auth.surface);
      if (mounted) await _offerBiometric(auth, account);
      auth.signedIn(account);
    } on NeedsLoginCodeException catch (e) {
      if (mounted) await _signInWithCode(auth, e);
    } on MustChangePasswordException {
      if (mounted) await _changeTemporaryPassword(auth);
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// The server sent a code (e-mail for a new device) or wants the
  /// authenticator code. Ask for it and sign in again; up to three tries.
  Future<void> _signInWithCode(AuthController auth, NeedsLoginCodeException first) async {
    var prompt = first.messageAr;
    for (var attempt = 0; attempt < 3 && mounted; attempt++) {
      final code = await _askCode(prompt, first.totp);
      if (code == null || !mounted) return;
      try {
        final account = await auth.repository.login(_phone.text, _password.text, auth.surface, code: code, totp: first.totp);
        if (mounted) await _offerBiometric(auth, account);
        auth.signedIn(account);
        return;
      } on MustChangePasswordException {
        if (mounted) await _changeTemporaryPassword(auth);
        return;
      } on NeedsLoginCodeException catch (e) {
        prompt = e.messageAr;
      } on AuthException catch (e) {
        if (mounted) showError(context, e.messageAr);
        return;
      }
    }
  }

  Future<String?> _askCode(String message, bool totp) {
    final ctrl = TextEditingController();
    return showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        title: Text(totp ? 'كود تطبيق التحقق' : 'كود الدخول'),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(message),
          const SizedBox(height: 12),
          TextField(
            controller: ctrl,
            autofocus: true,
            keyboardType: TextInputType.number,
            textDirection: TextDirection.ltr,
            textAlign: TextAlign.center,
            maxLength: 6,
            autofillHints: const [AutofillHints.oneTimeCode],
            decoration: const InputDecoration(labelText: 'الكود (6 أرقام)', counterText: ''),
            onSubmitted: (v) => Navigator.pop(context, v.trim()),
          ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.pop(context, ctrl.text.trim()), child: const Text('دخول')),
        ],
      ),
    );
  }

  /// First sign-in with the password ops gave out: pick a new one, then
  /// sign in with it without retyping anything.
  Future<void> _changeTemporaryPassword(AuthController auth) async {
    final first = TextEditingController();
    final second = TextEditingController();
    final key = GlobalKey<FormState>();
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('اختار كلمة مرور جديدة'),
        content: Form(
          key: key,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Text('دي أول مرة تدخل. غيّر كلمة المرور المؤقتة اللي وصلتك بواحدة تفتكرها.'),
            const SizedBox(height: 12),
            TextFormField(
              controller: first,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'كلمة المرور الجديدة (8 حروف أو أكتر)'),
              validator: (v) => (v ?? '').length < 8 ? '8 حروف على الأقل' : (v == _password.text ? 'لازم تبقى مختلفة عن المؤقتة' : null),
            ),
            const SizedBox(height: 8),
            TextFormField(
              controller: second,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'اكتبها تاني'),
              validator: (v) => v != first.text ? 'الكلمتين مش زي بعض' : null,
            ),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('إلغاء')),
          FilledButton(onPressed: () { if (key.currentState!.validate()) Navigator.pop(context, true); }, child: const Text('حفظ')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await auth.repository.changePassword(oldPassword: _password.text, newPassword: first.text);
      _password.text = first.text;
      final account = await auth.repository.login(_phone.text, _password.text, auth.surface);
      if (mounted) await _offerBiometric(auth, account);
      auth.signedIn(account);
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = AuthScope.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('ديزل', textAlign: TextAlign.center, style: Theme.of(context).textTheme.displaySmall),
                    const SizedBox(height: 4),
                    Text(widget.appTitle, textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 28),
                    GoogleSignInSection(onSignedIn: (account) => auth.signedIn(account)),
                    const SizedBox(height: 18),
                    const OrDivider(),
                    const SizedBox(height: 18),
                    TextFormField(
                      controller: _phone,
                      keyboardType: TextInputType.visiblePassword,
                      textDirection: TextDirection.ltr,
                      autocorrect: false,
                      enableSuggestions: false,
                      decoration: const InputDecoration(labelText: 'رقم الموبايل أو كود الحساب', hintText: '01012345678'),
                      validator: validateLoginField,
                      autofillHints: const [AutofillHints.username],
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _password,
                      obscureText: _obscure,
                      decoration: InputDecoration(
                        labelText: 'كلمة السر',
                        suffixIcon: IconButton(
                          tooltip: _obscure ? 'إظهار كلمة السر' : 'إخفاء كلمة السر',
                          icon: Icon(_obscure ? Icons.visibility : Icons.visibility_off),
                          onPressed: () => setState(() => _obscure = !_obscure),
                        ),
                      ),
                      validator: (v) => (v == null || v.isEmpty) ? 'اكتب كلمة السر' : null,
                      onFieldSubmitted: (_) => _submit(),
                      autofillHints: const [AutofillHints.password],
                    ),
                    const SizedBox(height: 24),
                    FilledButton(
                      onPressed: _busy ? null : _submit,
                      child: _busy
                          ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                          : const Text('دخول'),
                    ),
                    if (_biometricReady) ...[
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: _busy ? null : _biometricLogin,
                        icon: const Icon(Icons.fingerprint),
                        label: const Text('دخول بالبصمة أو الوش'),
                      ),
                    ],
                    TextButton(
                      onPressed: auth.repository.canResetPassword
                          ? () => Navigator.of(context).push(MaterialPageRoute<void>(
                                builder: (_) => AuthScope(controller: auth, child: const ResetPasswordScreen()),
                              ))
                          : () => showDialog<void>(
                                context: context,
                                builder: (context) => AlertDialog(
                                  title: const Text('نسيت كلمة السر؟'),
                                  content: const Text('كلّم فريق ديزل على الواتساب، وهيبعتلك كلمة سر مؤقتة تغيّرها أول ما تدخل.'),
                                  actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('تمام'))],
                                ),
                              ),
                      child: const Text('نسيت كلمة السر؟'),
                    ),
                    if (widget.allowSignUp) ...[
                      const SizedBox(height: 8),
                      OutlinedButton(
                        onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                          builder: (_) => AuthScope(controller: auth, child: const RegisterScreen()),
                        )),
                        child: const Text('حساب جديد'),
                      ),
                    ] else
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(
                          'حسابات الموظفين بيضيفها الأدمن. لو محتاج حساب كلّم مديرك.',
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
