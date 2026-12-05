import 'package:flutter/material.dart';

import '../../models/account.dart';
import '../../validation/egypt.dart';
import '../../widgets/common.dart';
import '../../legal/legal_screens.dart';
import '../auth_controller.dart';
import '../auth_repository.dart';
import '../mock_auth_repository.dart';
import 'otp_field.dart';

/// Sign-up: mobile (+ optional referral code, checked before the OTP is sent)
/// → OTP → name and password (spec §36.3, §53).
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

enum _Step { phone, otp, profile }

class _RegisterScreenState extends State<RegisterScreen> {
  final _phoneForm = GlobalKey<FormState>();
  final _profileForm = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _referral = TextEditingController();
  final _name = TextEditingController();
  final _address = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();

  _Step _step = _Step.phone;
  bool _busy = false;
  bool _acceptedTerms = false;
  AppRole? _role;
  String? _ticket;

  @override
  void dispose() {
    for (final c in [_phone, _referral, _name, _address, _password, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendOtp() async {
    if (!_phoneForm.currentState!.validate()) return;
    if (!_acceptedTerms) {
      showError(context, 'لازم توافق على شروط الاستخدام عشان تكمّل');
      return;
    }
    final repo = AuthScope.of(context).repository;
    if (!repo.usesOtp) {
      // No SMS yet: the admin's review is the verification.
      setState(() {
        _ticket = normalizeDigits(_phone.text.trim());
        _step = _Step.profile;
      });
      return;
    }
    await _run(() async {
      if (_referral.text.trim().isNotEmpty) await repo.validateReferralCode(_referral.text);
      await repo.requestOtp(_phone.text, OtpPurpose.register);
      setState(() => _step = _Step.otp);
    });
  }

  Future<void> _verify(String code) async {
    final repo = AuthScope.of(context).repository;
    await _run(() async {
      _ticket = await repo.verifyOtp(_phone.text, code, OtpPurpose.register);
      setState(() => _step = _Step.profile);
    });
  }

  Future<void> _create(AppRole role) async {
    if (!_profileForm.currentState!.validate()) return;
    final auth = AuthScope.of(context);
    final navigator = Navigator.of(context);
    await _run(() async {
      final account = await auth.repository.register(
        ticket: _ticket!,
        name: _name.text,
        password: _password.text,
        initialRole: role,
        referralCode: _referral.text.trim().isEmpty ? null : _referral.text,
        address: role == AppRole.agent ? _address.text.trim() : null,
      );
      auth.signedIn(account);
      navigator.popUntil((r) => r.isFirst);
    });
  }

  @override
  Widget build(BuildContext context) {
    final surface = AuthScope.of(context).surface;
    final roleChoices = surface == AppSurface.provider
        ? const [AppRole.driver, AppRole.owner, AppRole.agent]
        : const [AppRole.client];
    final role = _role ?? roleChoices.first;

    return Scaffold(
      appBar: AppBar(title: const Text('حساب جديد')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: switch (_step) {
                _Step.phone => Form(
                    key: _phoneForm,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (roleChoices.length > 1) ...[
                          Text('هتشتغل إيه على ديزل؟', style: Theme.of(context).textTheme.titleMedium),
                          const SizedBox(height: 8),
                          SegmentedButton<AppRole>(
                            segments: [
                              for (final r in roleChoices) ButtonSegment(value: r, label: Text(r.labelAr)),
                            ],
                            selected: {role},
                            onSelectionChanged: (s) => setState(() => _role = s.first),
                          ),
                          const SizedBox(height: 8),
                          Text('تقدر تضيف أدوار تانية لنفس الحساب بعدين.',
                              style: Theme.of(context).textTheme.bodySmall),
                          const SizedBox(height: 20),
                        ],
                        TextFormField(
                          controller: _phone,
                          keyboardType: TextInputType.phone,
                          textDirection: TextDirection.ltr,
                          decoration: const InputDecoration(labelText: 'رقم الموبايل', hintText: '01012345678'),
                          validator: validateMobileField,
                        ),
                        const SizedBox(height: 16),
                        TextFormField(
                          controller: _referral,
                          textDirection: TextDirection.ltr,
                          textCapitalization: TextCapitalization.characters,
                          decoration: InputDecoration(
                            labelText: AuthScope.of(context).repository.usesOtp ? 'كود الإحالة (اختياري)' : 'كود الوكيل (اختياري)',
                            hintText: 'REF-XXXXXXX',
                          ),
                        ),
                        const SizedBox(height: 12),
                        CheckboxListTile(
                          value: _acceptedTerms,
                          contentPadding: EdgeInsets.zero,
                          controlAffinity: ListTileControlAffinity.leading,
                          title: const Text('أوافق على شروط الاستخدام وسياسة الخصوصية'),
                          onChanged: (v) => setState(() => _acceptedTerms = v ?? false),
                        ),
                        Wrap(spacing: 4, children: [
                          TextButton(
                            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                                builder: (_) => const LegalDocScreen(kind: 'terms', title: 'شروط الاستخدام'))),
                            child: const Text('اقرأ الشروط'),
                          ),
                          TextButton(
                            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                                builder: (_) => const LegalDocScreen(kind: 'privacy', title: 'سياسة الخصوصية'))),
                            child: const Text('اقرأ سياسة الخصوصية'),
                          ),
                        ]),
                        const SizedBox(height: 12),
                        FilledButton(onPressed: _busy ? null : _sendOtp, child: Text(AuthScope.of(context).repository.usesOtp ? 'ابعت كود التحقق' : 'التالي')),
                      ],
                    ),
                  ),
                _Step.otp => OtpStep(
                    phoneLabel: normalizeEgyptMobile(_phone.text) ?? _phone.text,
                    devCode: () => switch (AuthScope.of(context).repository) {
                      final MockAuthRepository mock => mock.devOtpFor(_phone.text, OtpPurpose.register),
                      _ => null,
                    },
                    busy: _busy,
                    onSubmit: _verify,
                    onResend: () => _run(
                      () => AuthScope.of(context).repository.requestOtp(_phone.text, OtpPurpose.register),
                    ),
                  ),
                _Step.profile => Form(
                    key: _profileForm,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextFormField(
                          controller: _name,
                          decoration: const InputDecoration(labelText: 'الاسم بالكامل'),
                          validator: (v) => (v == null || v.trim().length < 3) ? 'اكتب اسمك' : null,
                        ),
                        const SizedBox(height: 16),
                        if (role == AppRole.agent) ...[
                          TextFormField(
                            controller: _address,
                            decoration: const InputDecoration(labelText: 'المحافظة والمنطقة اللي هتشتغل فيها'),
                            validator: (v) => (v == null || v.trim().length < 3) ? 'اكتب المحافظة والمنطقة' : null,
                          ),
                          const SizedBox(height: 16),
                        ],
                        TextFormField(
                          controller: _password,
                          obscureText: true,
                          decoration: const InputDecoration(labelText: 'كلمة السر', helperText: '8 حروف أو أرقام على الأقل'),
                          validator: validatePassword,
                        ),
                        const SizedBox(height: 16),
                        TextFormField(
                          controller: _confirm,
                          obscureText: true,
                          decoration: const InputDecoration(labelText: 'تأكيد كلمة السر'),
                          validator: (v) => v != _password.text ? 'كلمتين السر مش زي بعض' : null,
                        ),
                        const SizedBox(height: 24),
                        FilledButton(
                          onPressed: _busy ? null : () => _create(role),
                          child: const Text('إنشاء الحساب'),
                        ),
                      ],
                    ),
                  ),
              },
            ),
          ),
        ),
      ),
    );
  }
}
