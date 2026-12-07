import '../legal/legal_screens.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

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

  @override
  void initState() {
    super.initState();
    _themeMode.load();
  }

  void _seedNotifications() {
    // Sample notifications are for the offline demo only: a real account must
    // never see a trip or a bill that is not its own.
    if (_auth.isSignedIn && widget.repository is MockAuthRepository) _notifications.seedFor(_auth.activeRole);
    // تسجيل توكن الإشعارات مرة واحدة بعد الدخول (اختياري وبيتخطى بهدوء لو الإعدادات مش موجودة).
    if (_auth.isSignedIn) _push.start();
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
            builder: (context, _) => _auth.isSignedIn
                ? LegalGate(child: widget.home(context))
                : widget.emailCodeLogin
                    ? EmailCodeLoginScreen(appTitle: widget.title, allowSignUp: widget.surface != AppSurface.staff)
                    : LoginScreen(appTitle: widget.title, allowSignUp: widget.surface != AppSurface.staff),
          ),
        ),
      ),
      );
}

