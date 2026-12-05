import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;

import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

import '../models/account.dart';

/// Fingerprint / face sign-in. The device keeps only a revocable device token
/// in encrypted storage (Android Keystore / iOS Keychain), unlocked by the
/// phone's own biometric check.
class BiometricLogin {
  BiometricLogin(this.surface);

  final AppSurface surface;
  final _auth = LocalAuthentication();
  static const _storage = FlutterSecureStorage();

  /// Off under `flutter test`, where there is no biometric hardware.
  // مفيش بصمة في نسخة الويب، ولا في الاختبارات
  static final bool _supported = !kIsWeb && !Platform.environment.containsKey('FLUTTER_TEST');

  String get _key => 'diziel_device_token_${surface.name}';

  Future<bool> isAvailable() async {
    if (!_supported) return false;
    try {
      return await _auth.isDeviceSupported() && await _auth.canCheckBiometrics;
    } catch (_) {
      return false;
    }
  }

  Future<bool> isEnabled() async {
    if (!_supported) return false;
    try {
      return (await _storage.read(key: _key)) != null;
    } catch (_) {
      return false; // No secure storage (e.g. tests, unsupported device).
    }
  }

  Future<void> enable(String deviceToken) => _storage.write(key: _key, value: deviceToken);

  Future<void> disable() => _storage.delete(key: _key);

  /// Asks for the fingerprint or face, then returns the stored token, or null
  /// if the user cancelled or the check failed.
  Future<String?> unlock() async {
    final token = await _storage.read(key: _key);
    if (token == null) return null;
    try {
      final ok = await _auth.authenticate(
        localizedReason: 'أكّد إنك صاحب الحساب بالبصمة أو الوش',
        biometricOnly: true,
      );
      return ok ? token : null;
    } on PlatformException {
      return null;
    }
  }
}
