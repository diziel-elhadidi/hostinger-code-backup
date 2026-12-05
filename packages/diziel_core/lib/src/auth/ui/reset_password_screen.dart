import 'package:flutter/material.dart';

import '../../validation/egypt.dart';
import '../../widgets/common.dart';
import '../auth_controller.dart';
import '../auth_repository.dart';
import '../mock_auth_repository.dart';
import 'otp_field.dart';

class ResetPasswordScreen extends StatefulWidget {
  const ResetPasswordScreen({super.key});

  @override
  State<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends State<ResetPasswordScreen> {
  final _phoneForm = GlobalKey<FormState>();
  final _passwordForm = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _password = TextEditingController();
  int _step = 0;
  bool _busy = false;
  String? _ticket;

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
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

  @override
  Widget build(BuildContext context) {
    final repo = AuthScope.of(context).repository;
    return Scaffold(
      appBar: AppBar(title: const Text('استرجاع كلمة السر')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: switch (_step) {
                0 => Form(
                    key: _phoneForm,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextFormField(
                          controller: _phone,
                          keyboardType: TextInputType.phone,
                          textDirection: TextDirection.ltr,
                          decoration: const InputDecoration(labelText: 'رقم الموبايل'),
                          validator: validateMobileField,
                        ),
                        const SizedBox(height: 24),
                        FilledButton(
                          onPressed: _busy
                              ? null
                              : () {
                                  if (!_phoneForm.currentState!.validate()) return;
                                  _run(() async {
                                    await repo.requestOtp(_phone.text, OtpPurpose.resetPassword);
                                    setState(() => _step = 1);
                                  });
                                },
                          child: const Text('ابعت كود التحقق'),
                        ),
                      ],
                    ),
                  ),
                1 => OtpStep(
                    phoneLabel: normalizeEgyptMobile(_phone.text) ?? _phone.text,
                    devCode: () => repo is MockAuthRepository ? repo.devOtpFor(_phone.text, OtpPurpose.resetPassword) : null,
                    busy: _busy,
                    onSubmit: (code) => _run(() async {
                      _ticket = await repo.verifyOtp(_phone.text, code, OtpPurpose.resetPassword);
                      setState(() => _step = 2);
                    }),
                    onResend: () => _run(() => repo.requestOtp(_phone.text, OtpPurpose.resetPassword)),
                  ),
                _ => Form(
                    key: _passwordForm,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextFormField(
                          controller: _password,
                          obscureText: true,
                          decoration: const InputDecoration(labelText: 'كلمة السر الجديدة'),
                          validator: validatePassword,
                        ),
                        const SizedBox(height: 24),
                        FilledButton(
                          onPressed: _busy
                              ? null
                              : () {
                                  if (!_passwordForm.currentState!.validate()) return;
                                  final navigator = Navigator.of(context);
                                  final messenger = ScaffoldMessenger.of(context);
                                  _run(() async {
                                    await repo.resetPassword(ticket: _ticket!, newPassword: _password.text);
                                    messenger.showSnackBar(
                                      const SnackBar(content: Text('اتغيرت كلمة السر. ادخل بالكلمة الجديدة')),
                                    );
                                    navigator.pop();
                                  });
                                },
                          child: const Text('حفظ'),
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
