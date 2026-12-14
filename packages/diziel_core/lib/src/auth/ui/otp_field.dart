import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// 6-digit OTP input with a resend countdown.
class OtpStep extends StatefulWidget {
  const OtpStep({
    super.key,
    required this.phoneLabel,
    required this.onSubmit,
    required this.onResend,
    required this.busy,
    this.devCode,
  });

  final String phoneLabel;

  /// Shown only in debug builds with the mock backend, because no SMS is sent.
  final String? Function()? devCode;
  final ValueChanged<String> onSubmit;
  final Future<void> Function() onResend;
  final bool busy;

  @override
  State<OtpStep> createState() => _OtpStepState();
}

class _OtpStepState extends State<OtpStep> {
  static const _resendAfter = 60;
  final _code = TextEditingController();
  Timer? _timer;
  int _secondsLeft = _resendAfter;

  @override
  void initState() {
    super.initState();
    _startTimer();
  }

  void _startTimer() {
    _timer?.cancel();
    setState(() => _secondsLeft = _resendAfter);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (_secondsLeft <= 1) t.cancel();
      setState(() => _secondsLeft--);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('بعتنا كود من 6 أرقام على', textAlign: TextAlign.center),
          Text(widget.phoneLabel, textAlign: TextAlign.center, textDirection: TextDirection.ltr,
              style: Theme.of(context).textTheme.titleMedium),
          if (kDebugMode && widget.devCode?.call() != null)
            Container(
              margin: const EdgeInsets.only(top: 12),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: const Color(0xFFFFC043), borderRadius: BorderRadius.circular(10)),
              child: Text('نسخة تجربة: الكود هو ${widget.devCode!()}',
                  textAlign: TextAlign.center, style: const TextStyle(color: Colors.black, fontWeight: FontWeight.w800)),
            ),
          const SizedBox(height: 24),
          TextField(
            controller: _code,
            keyboardType: TextInputType.number,
            textAlign: TextAlign.center,
            textDirection: TextDirection.ltr,
            maxLength: 6,
            autofocus: true,
            autofillHints: const [AutofillHints.oneTimeCode],
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9٠-٩]'))],
            style: const TextStyle(fontSize: 28, letterSpacing: 12),
            decoration: const InputDecoration(counterText: '', hintText: '------'),
            onChanged: (v) {
              if (v.length == 6 && !widget.busy) widget.onSubmit(v);
            },
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: widget.busy ? null : () => widget.onSubmit(_code.text),
            child: const Text('تأكيد'),
          ),
          TextButton(
            onPressed: _secondsLeft > 0 || widget.busy
                ? null
                : () async {
                    await widget.onResend();
                    _startTimer();
                  },
            child: Text(_secondsLeft > 0 ? 'إعادة الإرسال بعد $_secondsLeft ثانية' : 'ابعت الكود تاني'),
          ),
        ],
      );
}
