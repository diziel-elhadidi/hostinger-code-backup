import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';

/// One place for the Google sign-in configuration. Nothing secret lives here:
/// Google identifies the app by its package name + SHA-1 (Android) or bundle
/// id (iOS), and the ID token is signed by Google and verified on our server.
///
/// Values arrive at build time:
///   flutter build apk --dart-define=GOOGLE_WEB_CLIENT_ID=...-....apps.googleusercontent.com
///   (iOS only)      --dart-define=GOOGLE_IOS_CLIENT_ID=...-....apps.googleusercontent.com
///
/// The web client id is the token audience the server checks. The Android
/// client id is not used in code at all: Play Services matches it from the
/// package name + signing certificate.
class GoogleAuthConfig {
  const GoogleAuthConfig({required this.webClientId, this.iosClientId = ''});

  /// Web (or "server") OAuth client id: the audience of the ID token.
  final String webClientId;

  /// iOS OAuth client id. Not used on Android or in the web build.
  final String iosClientId;

  static const webClientIdFromEnv = String.fromEnvironment('GOOGLE_WEB_CLIENT_ID');
  static const iosClientIdFromEnv = String.fromEnvironment('GOOGLE_IOS_CLIENT_ID');

  /// Tests and internal previews can inject a config without a build flag.
  static GoogleAuthConfig? override;

  static GoogleAuthConfig get current =>
      override ?? const GoogleAuthConfig(webClientId: webClientIdFromEnv, iosClientId: iosClientIdFromEnv);

  bool get isConfigured => webClientId.trim().isNotEmpty;

  /// Android needs only the web client id; iOS needs its own client id too.
  bool get isCompleteForPlatform {
    if (!isConfigured) return false;
    if (defaultTargetPlatform != TargetPlatform.iOS) return true;
    return iosClientId.trim().isNotEmpty;
  }

  /// Shown to the user when the build has no configuration yet. Says what is
  /// missing and points to the path that still works, without pretending the
  /// button is live.
  static const notConfiguredAr =
      'الدخول بجوجل لسه مش متظبط في النسخة دي (ناقص Client ID). استخدم الموبايل وكلمة السر، أو كلّم فريق ديزل.';
}

/// What the app gets back from Google. The server verifies [idToken]; the app
/// never trusts [email] on its own.
class GoogleIdToken {
  const GoogleIdToken({required this.idToken, required this.email, this.displayName});

  final String idToken;
  final String email;
  final String? displayName;
}

/// Thrown when the build has no Google configuration, so the screen can show a
/// clear message instead of a broken button.
class GoogleAuthNotConfigured implements Exception {
  const GoogleAuthNotConfigured([this.messageAr = GoogleAuthConfig.notConfiguredAr]);

  final String messageAr;

  @override
  String toString() => messageAr;
}

/// The user closed the Google sheet without choosing an account.
class GoogleAuthCancelled implements Exception {
  const GoogleAuthCancelled();
}

class GoogleAuthService {
  GoogleAuthService({GoogleAuthConfig? config}) : config = config ?? GoogleAuthConfig.current;

  final GoogleAuthConfig config;
  GoogleSignIn? _signIn;

  // The web plugin takes the client id from `clientId`; Android matches it from
  // the package name + certificate and only needs `serverClientId`; iOS takes
  // its own client id.
  GoogleSignIn get _client => _signIn ??= GoogleSignIn(
        clientId: kIsWeb
            ? config.webClientId
            : (defaultTargetPlatform == TargetPlatform.iOS && config.iosClientId.isNotEmpty ? config.iosClientId : null),
        serverClientId: config.webClientId,
        scopes: const ['email', 'openid'],
      );

  /// Opens the Google account sheet and returns the ID token. Throws
  /// [GoogleAuthNotConfigured] when the build has no client id, and
  /// [GoogleAuthCancelled] when the user backs out.
  Future<GoogleIdToken> signIn() async {
    if (!config.isCompleteForPlatform) throw const GoogleAuthNotConfigured();
    final user = await _client.signIn();
    if (user == null) throw const GoogleAuthCancelled();
    final auth = await user.authentication;
    final token = auth.idToken;
    if (token == null || token.isEmpty) {
      throw const GoogleAuthNotConfigured(
        'جوجل رجّع الحساب من غير idToken. اتأكد إن الـ Web Client ID متسجّل في إعداد التطبيق.',
      );
    }
    return GoogleIdToken(idToken: token, email: user.email, displayName: user.displayName);
  }

  Future<void> signOut() async {
    if (_signIn == null) return;
    await _signIn!.signOut();
  }
}
