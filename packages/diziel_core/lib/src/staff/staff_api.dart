import 'dart:convert';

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
        roleNames = {for (final e in ((meta['roles'] as Map?) ?? const {}).entries) '${e.key}': '${e.value}'},
        attachKinds = [for (final k in (((meta['attach'] as Map?)?['kinds']) as List? ?? const [])) '$k'],
        attachEntities = {for (final e in (((meta['attach'] as Map?)?['entities']) as List? ?? const [])) '$e'};

  final Map<String, dynamic> user;
  final Map<String, StaffEntity> entities;
  final Map<String, String> roleNames;

  /// Attachment kinds the server offers, and the record types that take files.
  final List<String> attachKinds;
  final Set<String> attachEntities;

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

  /// The employee record this account is tied to (`employees.code`), which is
  /// what a task's assignee points at.
  String get employee => '${user['employee'] ?? ''}';

  /// True when the server gave this account approval rights (`approves`): the
  /// section it may decide on, or every section for top management.
  bool get canApprove {
    final a = user['approves'];
    return a is Map && a.isNotEmpty;
  }

  /// Finance numbers (receivable, payable, profit) the server sends only to
  /// roles allowed to see money.
  bool get seesFinance => user['finance'] == true || user['money'] == true;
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

  /// The staff home in one call (`/api/home`): dashboard numbers, the
  /// employee's reminders and, for finance roles, the income summary.
  /// The files kept on one record.
  Future<List<StaffAttachment>> attachments(String entity, String code) async {
    final r = await api.get('attachments?entity=${Uri.encodeQueryComponent(entity)}&code=${Uri.encodeQueryComponent(code)}');
    return [for (final e in (r as List? ?? const [])) StaffAttachment(Map<String, dynamic>.from(e as Map))];
  }

  /// Uploads one file as base64, the same body the dashboard sends.
  Future<int> uploadAttachment({
    required String entity,
    required String code,
    required String kind,
    required String name,
    required List<int> bytes,
    String note = '',
  }) async {
    final r = await api.post('attachments', {
      'entity': entity,
      'code': code,
      'kind': kind,
      'name': name,
      'data': base64Encode(bytes),
      if (note.trim().isNotEmpty) 'note': note.trim(),
    });
    return r is Map ? ((r['id'] as num?)?.toInt() ?? 0) : 0;
  }

  Future<List<int>> attachmentBytes(int id) => api.getBytes('attachments/$id/file');

  Future<void> deleteAttachment(int id) async {
    await api.delete('attachments/$id');
  }

  Future<StaffHome> home() async => StaffHome(Map<String, dynamic>.from(await api.get('home') as Map));

  /// Task rows the server lets this employee see (`/api/tasks`).
  Future<List<StaffTask>> tasks() async {
    final r = await api.get('tasks');
    final rows = r is List ? r : const [];
    return [for (final x in rows) StaffTask(Map<String, dynamic>.from(x as Map))];
  }

  /// Starting, finishing or handing a task over: the entity update route.
  Future<void> updateTask(String code, Map<String, dynamic> patch) async =>
      api.put('tasks/${Uri.encodeComponent(code)}', patch, await geo.header());

  /// `POST /api/tasks/<code>/<start|done|approve|reject|cancel>`. The server
  /// decides who may run each one and answers with the new status.
  Future<String?> taskAction(String code, String action, {String note = ''}) async {
    final r = await api.post('tasks/${Uri.encodeComponent(code)}/$action', {'note': note}, await geo.header());
    return r is Map ? '${r['status'] ?? ''}' : null;
  }

  /// One row as the server shows it to this employee.
  Future<Map<String, dynamic>> row(String entity, String code) async =>
      Map<String, dynamic>.from(await api.get('$entity/${Uri.encodeComponent(code)}') as Map);

  /// The newest page of notifications with the unread total (`/api/notifications/list`).
  Future<StaffInbox> inbox({bool unreadOnly = false, int limit = 50}) async {
    final r = Map<String, dynamic>.from(
        await api.get('notifications/list?limit=$limit${unreadOnly ? '&unread=1' : ''}') as Map);
    return StaffInbox(
      unread: (r['unread'] as num?)?.toInt() ?? 0,
      items: [for (final x in (r['items'] as List? ?? const [])) StaffNotification(Map<String, dynamic>.from(x as Map))],
      more: r['more'] == true,
    );
  }

  Future<int> unread() async {
    final r = await api.get('notifications/count');
    return r is Map ? (r['unread'] as num?)?.toInt() ?? 0 : 0;
  }

  /// Marks one notification read, or all of them; returns the new unread total.
  Future<int> markRead({int? id, bool all = false}) async {
    final r = await api.post('notifications/read', all ? {'all': true} : {'id': id});
    return r is Map ? (r['unread'] as num?)?.toInt() ?? 0 : 0;
  }

  /// What waits for this employee's decision (`/api/approvals`).
  Future<StaffApprovals> approvals() async =>
      StaffApprovals(Map<String, dynamic>.from(await api.get('approvals') as Map));

  Future<int> approvalsCount() async {
    final r = await api.get('approvals/count');
    return r is Map ? (r['count'] as num?)?.toInt() ?? 0 : 0;
  }

  /// `POST /api/approvals/<entity>/<code>/approve|reject`. A rejection needs a reason.
  Future<void> decideApproval(String entity, String code, {required bool approve, String? note}) async =>
      api.post(
        'approvals/${Uri.encodeComponent(entity)}/${Uri.encodeComponent(code)}/${approve ? 'approve' : 'reject'}',
        {if (note != null && note.isNotEmpty) 'note': note},
        await geo.header(),
      );
}

/// A server timestamp: ISO text, or epoch milliseconds on the older rows.
DateTime? parseStamp(Object? v) {
  if (v == null) return null;
  if (v is num) return DateTime.fromMillisecondsSinceEpoch(v.toInt());
  return DateTime.tryParse('$v');
}

/// One row of `/api/tasks`. The server scopes the list; the screen keeps
/// "mine" by [assignee] and "waiting for my decision" by status.
class StaffTask {
  StaffTask(this.raw);
  final Map<String, dynamic> raw;

  String get code => '${raw['code'] ?? ''}';
  String get title => '${raw['title'] ?? ''}';
  String get status => '${raw['status'] ?? ''}';
  String get dueStatus => '${raw['due_status'] ?? ''}';
  String get due => '${raw['due'] ?? ''}';
  String get priority => '${raw['priority'] ?? ''}';
  String get assignee => '${raw['assignee'] ?? ''}';
  String get assigneeName => '${raw['assignee_name'] ?? ''}';
  String get details => '${raw['details'] ?? ''}';
  String get result => '${raw['result'] ?? ''}';
  String get proof => '${raw['proof_url'] ?? ''}';
  String get rejectReason => '${raw['reject_reason'] ?? ''}';
  String get project => '${raw['project_name'] ?? ''}';
  bool get needsApproval => '${raw['needs_approval'] ?? ''}' == 'نعم';
  bool get done => status == 'مكتملة' || status == 'منفذ';
  bool get cancelled => status == 'ملغاة';
  bool get open => !done && !cancelled;
  bool get waitingApproval => status == 'بانتظار الاعتماد';
  bool get started => status == 'قيد التنفيذ';
  bool get late => dueStatus == 'متأخرة';
  bool get dueToday => dueStatus == 'اليوم';
}

/// One notification from `/api/notifications`.
class StaffNotification {
  StaffNotification(this.raw);
  final Map<String, dynamic> raw;

  int get id => (raw['id'] as num?)?.toInt() ?? 0;
  String get title => '${raw['title'] ?? ''}';
  String get body => '${raw['body'] ?? ''}';
  String get url => '${raw['url'] ?? ''}';
  String? get refType => raw['ref_type'] == null ? null : '${raw['ref_type']}';
  String? get refCode => raw['ref_code'] == null ? null : '${raw['ref_code']}';
  bool get read => raw['read_at'] != null;
  DateTime? get at => parseStamp(raw['at']);
}

class StaffInbox {
  const StaffInbox({required this.unread, required this.items, this.more = false});
  final int unread;
  final List<StaffNotification> items;
  final bool more;
}

/// `/api/approvals`: records waiting for a decision, plus sign-up requests and
/// staff accounts created by clients or suppliers (top management only).
class StaffApprovals {
  StaffApprovals(this.raw);
  final Map<String, dynamic> raw;

  List<Map<String, dynamic>> _list(String k) => [
        for (final x in (raw[k] as List? ?? const [])) Map<String, dynamic>.from(x as Map),
      ];
  List<Map<String, dynamic>> get records => _list('records');
  List<Map<String, dynamic>> get signups => _list('signups');
  List<Map<String, dynamic>> get team => _list('team');
  int get count => records.length + signups.length + team.length;
}

/// `/api/home`: the dashboard block, the employee's reminders and (finance only)
/// the income statement summary.
class StaffHome {
  StaffHome(this.raw);
  final Map<String, dynamic> raw;

  Map<String, dynamic> get dashboard => Map<String, dynamic>.from((raw['dashboard'] as Map?) ?? const {});
  Map<String, dynamic> get totals => Map<String, dynamic>.from((dashboard['totals'] as Map?) ?? const {});
  Map<String, dynamic> get period => Map<String, dynamic>.from((dashboard['period'] as Map?) ?? const {});
  Map<String, dynamic> get finance => Map<String, dynamic>.from((dashboard['finance'] as Map?) ?? const {});
  List<Map<String, dynamic>> get activities => [
        for (final x in (raw['activities'] as List? ?? const [])) Map<String, dynamic>.from(x as Map),
      ];

  int num0(String k) => (totals[k] as num?)?.toInt() ?? 0;
  num money(String k) => (finance[k] as num?) ?? 0;
  num periodNum(String k) => (period[k] as num?) ?? 0;

  /// `offers_by_status` and friends: `[{label, n}]`, empty stages dropped.
  List<(String, int)> byStatus(String key) {
    final out = <(String, int)>[];
    for (final x in (dashboard[key] as List? ?? const [])) {
      if (x is! Map) continue;
      final n = (x['n'] as num?)?.toInt() ?? 0;
      if (n > 0) out.add(('${x['label'] ?? ''}', n));
    }
    return out;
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

/// One file kept on a record: a license, a receipt, a POD photo, a contract.
class StaffAttachment {
  StaffAttachment(this.raw);

  final Map<String, dynamic> raw;

  int get id => (raw['id'] as num?)?.toInt() ?? 0;
  String get kind => '${raw['kind'] ?? ''}';
  String get name => '${raw['name'] ?? ''}';
  String get mime => '${raw['mime'] ?? ''}';
  int get size => (raw['size'] as num?)?.toInt() ?? 0;
  String get note => '${raw['note'] ?? ''}';
  String get createdAt => '${raw['created_at'] ?? ''}';
  String get createdBy => '${raw['created_by'] ?? ''}';
  bool get isImage => mime.startsWith('image/');
  bool get canDelete => raw['can_delete'] == true;

  String get sizeLabel {
    if (size >= 1024 * 1024) return '${(size / (1024 * 1024)).toStringAsFixed(1)} ميجا';
    if (size >= 1024) return '${(size / 1024).round()} ك.ب';
    return '$size بايت';
  }
}
