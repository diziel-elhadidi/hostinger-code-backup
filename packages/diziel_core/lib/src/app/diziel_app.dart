import 'dart:async';

import '../legal/legal_screens.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import '../api/http_auth_repository.dart';
import '../auth/auth_controller.dart';
import '../auth/auth_repository.dart';
import '../auth/mock_auth_repository.dart';
import '../auth/ui/email_login_screen.dart';
import '../auth/ui/login_screen.dart';
import '../models/account.dart';
import '../notifications/notifications.dart';
import '../theme/app_theme.dart';
import '../push/push_service.dart';
import '../theme/theme_mode_controller.dart';
import 'services.dart';
import 'splash.dart';
import '../../l10n/app_localizations.dart';

/// Shared app shell: Arabic (Egypt), right-to-left, one theme, and an auth
/// gate in front of the app's home.
class DizielApp extends StatefulWidget {
  const DizielApp({
    super.key,
    required this.title,
    required this.surface,
    required this.repository,
    required this.services,
    required this.home,
    this.splashFlavor = DzSplashFlavor.client,
    this.emailCodeLogin = false,
  });

  final String title;
  final AppSurface surface;
  final AuthRepository repository;
  final DzServices services;

  /// Built only when a user with a role in [surface] is signed in.
  final WidgetBuilder home;

  /// Same identity for every app, with the app's own accent.
  final DzSplashFlavor splashFlavor;

  /// Client apps sign in with an e-mailed code, not a password + authenticator.
  final bool emailCodeLogin;

  @override
  State<DizielApp> createState() => _DizielAppState();
}

class _DizielAppState extends State<DizielApp> {
  late final AuthController _auth = AuthController(repository: widget.repository, surface: widget.surface)
    ..addListener(_seedNotifications);
  final _notifications = NotificationCenter();
  final _themeMode = ThemeModeController();
  final _push = PushService();
  final _messenger = GlobalKey<ScaffoldMessengerState>();

  /// استرجاع الجلسة المحفوظة عند فتح التطبيق: فيه كوكي محفوظ؟ نداء `meta`
  /// واحد. نجح = دخول مباشر من غير شاشة دخول. رجع 401 `session: invalid` =
  /// الجلسة انتهت (الـApiClient بيمسح الكوكي) وشاشة الدخول.
  /// أي فشل تاني (نت، ٥٠٢، مهلة) = شاشة «جرّب تاني»: المستخدم مش بره،
  /// إحنا بس مش قادرين نسأل السيرفر دلوقتي.
  bool _restoring = false;
  bool _restoreFailed = false;
  bool _storageWarned = false;

  @override
  void initState() {
    super.initState();
    _themeMode.load();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    // الاسترجاع ليه علاقة بالـHTTP بس؛ التطبيقات اللي على بيانات وهمية تفضل
    // على شاشة الدخول زي ما هي.
    final repository = widget.repository;
    if (repository is! HttpAuthRepository) return;
    setState(() {
      _restoring = true;
      _restoreFailed = false;
    });
    try {
      final account = await repository.restoreSession(widget.surface).timeout(const Duration(seconds: 25));
      if (account != null && mounted) _auth.signedIn(account);
    } on TimeoutException {
      if (mounted) setState(() => _restoreFailed = true);
    } on AuthException {
      if (mounted) setState(() => _restoreFailed = true);
    } catch (_) {
      // مفيش جلسة صالحة: شاشة الدخول زي ما هي.
    } finally {
      if (mounted) setState(() => _restoring = false);
      _warnIfStorageFailed();
    }
  }

  /// لو التليفون مش قادر يحفظ الجلسة أو معرّف الجهاز، المستخدم لازم يعرف إنه
  /// هيدخل تاني بعد ما يقفل التطبيق (ومعرّف مش محفوظ = جلسة أقصر).
  void _warnIfStorageFailed() {
    if (_storageWarned) return;
    final api = switch (widget.repository) { HttpAuthRepository r => r.api, _ => null };
    if (api == null) return;
    final problems = <String>[
      if (api.storeError != null) 'مش قادرين نحفظ بيانات الدخول على التليفون.',
      if (!api.deviceIdPersisted) 'ومش قادرين نحفظ هوية الجهاز، فالجلسة هتكون أقصر.',
    ];
    if (problems.isEmpty) return;
    _storageWarned = true;
    debugPrint('storage: ${api.storeError} / didError: ${api.deviceIdError}');
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _messenger.currentState?.showSnackBar(SnackBar(
        content: Text('${problems.join(' ')} هتحتاج تدخل تاني لما تقفل التطبيق.'),
        duration: const Duration(seconds: 10),
      ));
    });
  }

  void _seedNotifications() {
    // Sample notifications are for the offline demo only: a real account must
    // never see a trip or a bill that is not its own.
    if (_auth.isSignedIn && widget.repository is MockAuthRepository) _notifications.seedFor(_auth.activeRole);
    // تسجيل توكن الإشعارات مرة واحدة بعد الدخول (اختياري وبيتخطى بهدوء لو الإعدادات مش موجودة).
    if (_auth.isSignedIn) _push.start();
    if (_auth.isSignedIn) _warnIfStorageFailed();
  }

  @override
  void dispose() {
    _auth.dispose();
    _notifications.dispose();
    _themeMode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<ThemeMode>(
        valueListenable: _themeMode,
        builder: (context, mode, _) => MaterialApp(
        title: widget.title,
        debugShowCheckedModeBanner: false,
        scaffoldMessengerKey: _messenger,
        locale: const Locale('ar', 'EG'),
        supportedLocales: DzStrings.supportedLocales,
        localizationsDelegates: const [...GlobalMaterialLocalizations.delegates, DzStrings.delegate],
        theme: DzTheme.light(),
        darkTheme: DzTheme.dark(),
        // الافتراضي يتبع الجهاز؛ المستخدم يقدر يبدّل من زرار وضع العرض.
        themeMode: mode,
        builder: (context, child) => ServicesScope(
          services: widget.services,
          child: ThemeModeScope(
            controller: _themeMode,
            child: AuthScope(
              controller: _auth,
              child: NotificationsScope(center: _notifications, child: child!),
            ),
          ),
        ),
        home: DzSplashGate(
          flavor: widget.splashFlavor,
          child: ListenableBuilder(
            listenable: _auth,
            builder: (context, _) {
              if (_auth.isSignedIn) return LegalGate(child: widget.home(context));
              // لحد ما نداء `meta` يرجّع، تحميل بدل شاشة الدخول.
              if (_restoring) return const _RestoringSession();
              if (_restoreFailed) {
                return _RestoreFailed(
                  onRetry: _restoreSession,
                  onSignIn: () => setState(() => _restoreFailed = false),
                );
              }
              return widget.emailCodeLogin
                  ? EmailCodeLoginScreen(appTitle: widget.title, allowSignUp: widget.surface != AppSurface.staff)
                  : LoginScreen(appTitle: widget.title, allowSignUp: widget.surface != AppSurface.staff);
            },
          ),
        ),
      ),
      );
}

/// شاشة انتظار قصيرة أثناء استرجاع الجلسة.
class _RestoringSession extends StatelessWidget {
  const _RestoringSession();

  @override
  Widget build(BuildContext context) => const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
}

/// شاشة «مش قادرين نوصل للسيرفر» — بتظهر بدل شاشة الدخول لما نداء `meta`
/// يفشل لسبب مؤقت (ريستارت، شبكة ضعيفة). الجلسة المحفوظة زي ما هي، فمجرد
/// «جرّب تاني» بينجح من غير ما المستخدم يكتب كلمة السر.
class _RestoreFailed extends StatelessWidget {
  const _RestoreFailed({required this.onRetry, required this.onSignIn});

  final Future<void> Function() onRetry;
  final VoidCallback onSignIn;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(Icons.wifi_off_rounded, size: 52, color: cs.onSurfaceVariant),
            const SizedBox(height: 14),
            Text('مش قادرين نوصل بالسيرفر',
                style: TextStyle(color: cs.onSurface, fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Text('حسابك لسه محفوظ على الجهاز. اتأكد من النت وجرّب تاني.',
                textAlign: TextAlign.center,
                style: TextStyle(color: cs.onSurfaceVariant, fontSize: 13, height: 1.6)),
            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              height: 48,
              child: FilledButton.icon(
                onPressed: () => onRetry(),
                icon: const Icon(Icons.refresh, size: 20),
                label: const Text('جرّب تاني'),
              ),
            ),
            TextButton(onPressed: onSignIn, child: const Text('الدخول بحساب تاني')),
          ]),
        ),
      ),
    );
  }
}
