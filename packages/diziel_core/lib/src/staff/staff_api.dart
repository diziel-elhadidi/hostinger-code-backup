import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:geolocator/geolocator.dart';

import '../api/api_client.dart';
import '../auth/auth_repository.dart';
import '../validation/egypt.dart';

/// The server asked for a second step after the password: a code from an
/// authenticator app ([totp]) or a code sent by e-mail.
class StaffNeedsCode extends AuthException {
  const StaffNeedsCode(super.messageAr, {required this.totp});
  final bool totp;
}

/// One field of a server entity, as `/api/meta` describes it.
class StaffField {
  StaffField(Map j)
      : key = '${j['k']}',
        label = '${j['l'] ?? j['k']}',
        type = '${j['t'] ?? 'text'}',
        required = j['req'] == true,
        auto = j['auto'] == true,
        computed = j['computed'] == true,
        noForm = j['noform'] == true,
        editable = j['editable'] != false,
        group = j['group'] as String?,
        ref = j['ref'] as String?,
        currency = j['cur'] as String?,
        hint = j['hint'] as String?,
        options = [for (final o in (j['opts'] as List? ?? const [])) '$o'];

  final String key;
  final String label;
  final String type;
  final bool required;
  final bool auto;
  final bool computed;
  final bool noForm;
  final bool editable;
  final String? group;
  final String? ref;
  final String? currency;
  final String? hint;
  final List<String> options;

  bool get inForm => !auto && !computed && !noForm;
}

/// One server entity (leads, parties, offers ...): title, fields and what this user may do.
class StaffEntity {
  StaffEntity(this.key, Map j)
      : title = '${j['title'] ?? key}',
        fields = [for (final f in (j['fields'] as List? ?? const [])) StaffField(f as Map)],
        groups = {for (final e in ((j['groups'] as Map?) ?? const {}).entries) '${e.key}': '${e.value}'},
        hiddenGroups = {for (final g in (j['hiddenGroups'] as List? ?? const [])) '$g'},
        badges = {for (final e in ((j['badge_status'] as Map?) ?? const {}).entries) '${e.key}': '${e.value}'},
        canCreate = (j['can'] as Map?)?['create'] == true,
        canUpdate = (j['can'] as Map?)?['update'] == true,
        system = j['system'] == true;

  final String key;
  final String title;
  final List<StaffField> fields;
  final Map<String, String> groups;
  final Set<String> hiddenGroups;

  /// Stage name → colour (`#RRGGBB`), used for the stage of a row.
  final Map<String, String> badges;
  final bool canCreate;
  final bool canUpdate;
  final bool system;

  /// The field that carries the stage/status shown as a coloured badge.
  StaffField? get badgeField {
    for (final f in fields) {
      if (f.options.isNotEmpty && f.options.any(badges.containsKey)) return f;
    }
    return null;
  }

  /// A readable name for a row: its name, else its code.
  String rowTitle(Map row) {
    for (final k in const ['name', 'title', 'route', 'subject']) {
      final v = row[k];
      if (v != null && '$v'.trim().isNotEmpty) return '$v';
    }
    return '${row['code'] ?? row['id'] ?? ''}';
  }
}

/// The signed-in employee as the server sees them.
class StaffSession {
  StaffSession(Map meta)
      : user = Map<String, dynamic>.from(meta['user'] as Map),
        entities = {
          for (final e in ((meta['entities'] as Map?) ?? const {}).entries) '${e.key}': StaffEntity('${e.key}', e.value as Map),
        },
        roleNames = {for (final e in ((meta['roles'] as Map?) ?? const {}).entries) '${e.key}': '${e.value}'};

  final Map<String, dynamic> user;
  final Map<String, StaffEntity> entities;
  final Map<String, String> roleNames;

  String get name => '${user['name'] ?? user['username'] ?? ''}';
  String get username => '${user['username'] ?? ''}';
  String get role => '${user['role'] ?? ''}';
  String get roleName => '${user['role_name'] ?? roleNames[role] ?? role}';
  bool get isOwner => user['is_owner'] == true;
  bool get seesPrices => user['sees_prices'] == true;
  bool get finance => user['finance'] == true;
  bool get mustChange => user['must_change'] == true;

  /// sales / sales_mgr: representatives (مندوب).
  bool get isSales => role == 'sales' || role == 'sales_mgr';
  bool get isOps => role == 'operations' || role == 'ops_mgr' || role == 'fleet_mgr' || role == 'data';
  bool get isAccounts => role == 'accountant' || role == 'acc_mgr';
  bool get isAdmin => role == 'admin' || role == 'executive' || isOwner;
}

/// Staff side of the diziel.app API (`X-App-Area: staff`, cookie `sid`).
class StaffApi {
  StaffApi(this.api, {GeoStamp? geo}) : geo = geo ?? GeoStamp();

  final ApiClient api;
  final GeoStamp geo;

  Future<StaffSession> me() async => StaffSession(Map<String, dynamic>.from(await api.get('meta') as Map));

  /// Throws [StaffNeedsCode] when the server wants a second step; call again with [otp].
  Future<StaffSession> login(String username, String password, {String? otp, bool remember = false}) async {
    final body = {
      'username': normalizeDigits(username.trim()),
      'password': password,
      if (otp != null && otp.isNotEmpty) 'otp': otp,
      if (remember) 'remember': 1,
    };
    dynamic r;
    try {
      r = await api.post('login', body);
    } on ApiException catch (e) {
      final b = e.body;
      if (b['need2fa'] == true || b['need_email_otp'] == true) {
        throw StaffNeedsCode(e.messageAr, totp: b['need2fa'] == true);
      }
      rethrow;
    }
    if (r is Map && (r['need2fa'] == true || r['need_email_otp'] == true)) {
      throw StaffNeedsCode('${r['error'] ?? r['message'] ?? 'اكتب الكود'}', totp: r['need2fa'] == true);
    }
    return me();
  }

  Future<void> logout() async {
    try {
      await api.post('logout');
    } catch (_) {}
    await api.setSession(null);
  }

  Future<List<Map<String, dynamic>>> list(String entity) async {
    final r = await api.get(entity);
    final rows = r is List ? r : (r is Map ? (r['rows'] ?? r['items'] ?? const []) : const []);
    return [for (final x in rows as List) Map<String, dynamic>.from(x as Map)];
  }

  /// Every change carries the employee's position (owner decision: location with each action).
  Future<dynamic> create(String entity, Map<String, dynamic> body) async => api.post(entity, body, await geo.header());

  Future<dynamic> update(String entity, String code, Map<String, dynamic> body) async =>
      api.put('$entity/${Uri.encodeComponent(code)}', body, await geo.header());

  Future<List<Map<String, dynamic>>> myTasks() async {
    final r = await api.get('activities/mine');
    final rows = r is List ? r : (r is Map ? (r['rows'] ?? r['items'] ?? const []) : const []);
    return [for (final x in rows as List) Map<String, dynamic>.from(x as Map)];
  }
}

/// Position of the employee at the moment of an action, sent as `X-Geo: lat,lng,accuracy,time`.
/// Only while the app is in use and only after the employee agreed once. Without consent or
/// a fix the header says why (`none:<reason>`), so a missing position is visible, not silent.
class GeoStamp {
  GeoStamp({FlutterSecureStorage? storage}) : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;
  static const _key = 'diziel_staff_geo_consent';
  bool? _consent;

  Future<bool?> consent() async {
    if (_consent != null) return _consent;
    try {
      final v = await _storage.read(key: _key);
      _consent = v == null ? null : v == '1';
    } catch (_) {}
    return _consent;
  }

  Future<void> setConsent(bool yes) async {
    _consent = yes;
    try {
      await _storage.write(key: _key, value: yes ? '1' : '0');
    } catch (_) {}
  }

  Future<Map<String, String>> header() async {
    final now = DateTime.now().toUtc().toIso8601String();
    if (await consent() != true) return {'X-Geo': 'none:no-consent;$now'};
    try {
      var p = await Geolocator.checkPermission();
      if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
      if (p == LocationPermission.denied || p == LocationPermission.deniedForever) {
        return {'X-Geo': 'none:permission;$now'};
      }
      if (!await Geolocator.isLocationServiceEnabled()) return {'X-Geo': 'none:gps-off;$now'};
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 6)),
      ).catchError((_) async => (await Geolocator.getLastKnownPosition())!);
      return {'X-Geo': '${pos.latitude.toStringAsFixed(6)},${pos.longitude.toStringAsFixed(6)},${pos.accuracy.round()},${pos.timestamp.toUtc().toIso8601String()}'};
    } catch (_) {
      return {'X-Geo': 'none:no-fix;$now'};
    }
  }
}
