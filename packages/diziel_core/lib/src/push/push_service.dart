import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import '../notifications/notifications.dart';

/// بيربط تسجيل التوكن بعميل الـAPI بتاع التطبيق (بيتظبط أول ما الـrepository يتبني).
class PushTokens {
  PushTokens._();

  static ApiClient? _api;

  static void attach(ApiClient api) => _api = api;

  /// POST /api/notify/token — السيرفر بيحفظ التوكن في جدول push_tokens.
  static Future<void> send(String token, String platform) async {
    final api = _api;
    if (api == null) return;
    await api.post('notify/token', {'token': token, 'platform': platform});
  }
}

/// تسجيل توكن الإشعارات (FCM) على السيرفر بعد تسجيل الدخول وعند تجديد التوكن.
///
/// الإشعارات اختيارية: لو إعدادات Firebase مش موجودة على الجهاز
/// (`google-services.json` للأندرويد / `GoogleService-Info.plist` لـiOS /
/// إعدادات الويب) الكود بيسكت من غير ما يوقف التطبيق أو يرمي خطأ للمستخدم.
class PushService {
  PushService();

  bool _started = false;

  Future<void> start() async {
    if (_started) return;
    _started = true;
    try {
      if (Firebase.apps.isEmpty) await Firebase.initializeApp();
      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;
      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) await _send(token);
      messaging.onTokenRefresh.listen((fresh) {
        if (fresh.isNotEmpty) _send(fresh);
      });
      // الضغط على إشعار والتطبيق مقفول (أو في الخلفية) — بنسجّل الـurl عشان
      // التطبيق يفتح الشاشة الصح.
      FirebaseMessaging.onMessageOpenedApp.listen((m) => PushOpened.url.value = m.data['url'] ?? '');
      final initial = await messaging.getInitialMessage();
      if (initial != null) PushOpened.url.value = initial.data['url'] ?? '';
    } catch (e) {
      // مفيش إعدادات Firebase لسه — بنكمل من غير إشعارات.
      debugPrint('push: متوقف ($e)');
    }
  }

  Future<void> _send(String token) async {
    try {
      await PushTokens.send(token, kIsWeb ? 'web' : defaultTargetPlatform.name);
    } catch (e) {
      debugPrint('push: تعذّر تسجيل التوكن ($e)');
    }
  }
}
