import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

import '../auth/auth_repository.dart';
import 'web_client_stub.dart' if (dart.library.js_interop) 'web_client_web.dart' as web;

/// Talks to the diziel.app server (the same backend as the website and the
/// staff system). Auth is the server's own session cookie `sid`, kept in
/// encrypted storage. Every non-GET request carries `X-Requested-With: app`,
/// which the server requires.
class ApiClient {
  ApiClient({required this.baseUrl, String area = 'client', http.Client? client, FlutterSecureStorage? storage})
      : _defaultArea = area,
        _area = area,
        _http = client ?? web.makeHttpClient(),
        _storage = storage ?? const FlutterSecureStorage();

  /// e.g. `https://diziel.app`, or `http://localhost:3000` for a local server
  /// reached from a USB-connected phone through `adb reverse`.
  final String baseUrl;

  /// `X-App-Area`: the server keeps a party session (cookie `csid`) apart from a
  /// staff session (cookie `sid`) and picks one by this header. Values the server
  /// knows: client, supplier, driver, agent, staff. The partner app serves
  /// owners, drivers and agents, so it switches area after sign-in when the
  /// server names the account's own area, and keeps it with the session.
  String get area => _area;
  String _area;
  final String _defaultArea;
  static const _areaKey = 'diziel_area';
  final http.Client _http;
  final FlutterSecureStorage _storage;
  static const _cookieKey = 'diziel_sid';

  /// The session cookie as `name=value` (`csid=…` or `sid=…`).
  String? _sid;
  bool _loaded = false;

  Future<String?> get session async {
    if (!_loaded) {
      try {
        _sid = await _storage.read(key: _cookieKey);
        if (_sid != null) _area = await _storage.read(key: _areaKey) ?? _defaultArea;
      } catch (_) {}
      _loaded = true;
    }
    return _sid;
  }

  /// Cookie header for the stored session; older installs stored only the `sid` value.
  static String _cookie(String s) => s.contains('=') ? s : 'sid=$s';

  Map<String, String> _headers(String? sid) => {
        'X-Requested-With': 'app',
        'X-App-Area': area,
        if (sid != null && !web.isWeb) 'Cookie': _cookie(sid),
      };

  /// Small on-device copy of the last good answer (for a weak connection). Wiped on sign-out.
  static const _cacheKeys = ['diziel_cache_driver_home'];

  Future<String?> cacheRead(String key) async {
    try {
      return await _storage.read(key: key);
    } catch (_) {
      return null;
    }
  }

  Future<void> cacheWrite(String key, String value) async {
    try {
      await _storage.write(key: key, value: value);
    } catch (_) {}
  }

  /// Switches the app area (and remembers it with the session).
  Future<void> setArea(String area) async {
    await session;
    _area = area;
    try {
      await _storage.write(key: _areaKey, value: area);
    } catch (_) {}
  }

  Future<void> setSession(String? sid) async {
    _sid = sid;
    _loaded = true;
    try {
      sid == null ? await _storage.delete(key: _cookieKey) : await _storage.write(key: _cookieKey, value: sid);
      if (sid == null) {
        _area = _defaultArea;
        await _storage.delete(key: _areaKey);
        for (final k in _cacheKeys) {
          await _storage.delete(key: k);
        }
      }
    } catch (_) {}
  }

  Future<dynamic> get(String path) => _send('GET', path);
  Future<dynamic> post(String path, [Map<String, dynamic>? body, Map<String, String>? headers]) => _send('POST', path, body, headers);
  Future<dynamic> put(String path, [Map<String, dynamic>? body, Map<String, String>? headers]) => _send('PUT', path, body, headers);
  Future<dynamic> delete(String path) => _send('DELETE', path);

  /// Raw file (images, PDFs) with the same session and error handling.
  Future<List<int>> getBytes(String path) async {
    final sid = await session;
    final req = http.Request('GET', Uri.parse('$baseUrl/api/$path'))..headers.addAll(_headers(sid));
    late http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(req).timeout(const Duration(seconds: 40)));
    } catch (_) {
      throw const AuthException('مفيش اتصال بالسيرفر. اتأكد من النت وجرّب تاني');
    }
    if (res.statusCode >= 400) throw ApiException(res.statusCode == 404 ? 'المستند مش موجود أو مش متاح ليك' : 'حصلت مشكلة (${res.statusCode})', res.statusCode, const {});
    return res.bodyBytes;
  }

  Future<dynamic> _send(String method, String path, [Map<String, dynamic>? body, Map<String, String>? extra]) async {
    final sid = await session;
    final req = http.Request(method, Uri.parse('$baseUrl/api/$path'))
      ..headers.addAll({
        'Accept': 'application/json',
        'Content-Type': 'application/json; charset=utf-8',
        ...?extra,
        ..._headers(sid),
      });
    if (body != null) req.body = jsonEncode(body);
    late http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(req).timeout(const Duration(seconds: 20)));
    } catch (_) {
      throw const AuthException('مفيش اتصال بالسيرفر. اتأكد من النت وجرّب تاني');
    }
    final setCookie = res.headers['set-cookie'];
    if (setCookie != null) {
      // `csid` (party) or `sid` (staff); the leading boundary keeps `sid` from matching inside `csid`.
      // Prefer this area's cookie when the server sets or clears both in one answer.
      final found = {for (final m in RegExp(r'(?:^|[\s,;])(c?sid)=([^;,]*)').allMatches(setCookie)) m.group(1)!: m.group(2)!};
      final want = area == 'staff' ? 'sid' : 'csid';
      final name = found.containsKey(want) ? want : (found.isEmpty ? null : found.keys.first);
      if (name != null) await setSession(found[name]!.isEmpty ? null : '$name=${found[name]}');
    }
    final text = utf8.decode(res.bodyBytes);
    final data = text.isEmpty ? null : jsonDecode(text);
    if (res.statusCode >= 400) {
      if (res.statusCode == 401 && sid != null) await setSession(null);
      var msg = data is Map && data['error'] is String ? data['error'] as String : 'حصلت مشكلة (${res.statusCode})';
      if (res.statusCode == 404 && msg == 'غير موجود' && notOnServerYet(path)) msg = unavailableMessage;
      if (res.statusCode == 403 && path.split('?').first.startsWith('driver/')) msg = driverNotLinkedMessage;
      throw ApiException(msg, res.statusCode, data is Map ? Map<String, dynamic>.from(data) : const {});
    }
    return data;
  }
}

/// Routes the apps already use that the production server (dashboard.diziel.app)
/// does not serve yet: agent links and fleet, car accounts, truck requests,
/// driver money and SOS. The server answers them with a bare 404 «غير موجود»;
/// the app shows [unavailableMessage] instead. Once the server serves a route,
/// it simply works.
bool notOnServerYet(String path) {
  final p = path.split('?').first;
  return (p.startsWith('agent/') && p != 'agent/home') ||
      p.startsWith('portal/car-') ||
      p.startsWith('portal/agent-') ||
      p.startsWith('portal/truck-agents') ||
      p.startsWith('portal/truck-requests') ||
      (p.startsWith('portal/trucks/') && (p.endsWith('/agent') || p.endsWith('/agent-change'))) ||
      (p.startsWith('portal/shipments/') && p.contains('/agent-price/')) ||
      p == 'driver/money' ||
      p == 'driver/sos';
}

const unavailableMessage = 'الخدمة دي لسه مش متاحة في ديزل حالياً. لو محتاجها كلّم فريق ديزل على الواتساب.';

/// The live driver routes accept the driver role or a portal account linked to a
/// driver record; anything else gets 403 from the server.
const driverNotLinkedMessage = 'الحساب ده مش مربوط بعربية. كلّم الإدارة تربطه.';

class ApiException extends AuthException {
  const ApiException(super.messageAr, this.status, this.body);
  final int status;
  final Map<String, dynamic> body;
}
