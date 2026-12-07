import 'dart:async';

import 'package:flutter/material.dart';

import 'install_app_stub.dart' if (dart.library.js_interop) 'install_app_web.dart' as platform;

/// زر «ثبّت التطبيق» على الويب: بيظهر بس لما المتصفح يبقى جاهز يفتح نافذة
/// التثبيت (beforeinstallprompt). على الآيفون مفيش حدث زي ده، فبنعرض خطوات
/// «شارك ← إضافة إلى الشاشة الرئيسية» بدل زرار مش شغال.
class InstallAppButton extends StatefulWidget {
  const InstallAppButton({super.key});

  @override
  State<InstallAppButton> createState() => _InstallAppButtonState();
}

class _InstallAppButtonState extends State<InstallAppButton> {
  bool _ready = false;
  bool _ios = false;

  @override
  void initState() {
    super.initState();
    _ios = platform.isIosBrowser();
    _watch();
  }

  /// الحدث بيوصل من المتصفح في أي وقت بعد فتح الصفحة، فبنبص عليه كل ثانية
  /// لأول ٣٠ ثانية وبعدها بنسيب الزرار مخفي.
  Future<void> _watch() async {
    for (var i = 0; i < 30; i++) {
      if (!mounted) return;
      if (platform.canInstall()) {
        setState(() => _ready = true);
        return;
      }
      await Future<void>.delayed(const Duration(seconds: 1));
    }
  }

  Future<void> _install() async {
    final opened = platform.promptInstall();
    if (!mounted) return;
    setState(() => _ready = false);
    if (!opened) return;
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('كمّل التثبيت من نافذة المتصفح')));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (_ready) {
      // ثانوي عن قصد: الإجراء الأساسي في الشاشة واحد بس (ابعت الكود / دخول).
      return OutlinedButton.icon(
        onPressed: _install,
        icon: const Icon(Icons.install_mobile, size: 18),
        label: const Text('ثبّت التطبيق'),
      );
    }
    if (_ios) {
      return Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.ios_share, size: 18, color: theme.colorScheme.primary),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              'تثبيت على الآيفون: زرار المشاركة ← «إضافة إلى الشاشة الرئيسية»',
              style: theme.textTheme.bodySmall,
            ),
          ),
        ],
      );
    }
    return const SizedBox.shrink();
  }
}
