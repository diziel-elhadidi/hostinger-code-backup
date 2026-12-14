import 'dart:convert';

import '../api/api_client.dart';
import '../auth/auth_repository.dart';
import '../tracking/points_uploader.dart';

/// Trip stages exactly as diziel.app names them. The server only accepts the
/// next stage, so the app never skips one.
const driverStages = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];

/// What the driver presses to move to each stage.
String driverStageAction(String to) => switch (to) {
      'تم التحميل' => 'تم التحميل',
      'في الطريق' => 'اتحركت في الطريق',
      'تم التسليم' => 'تم التسليم',
      _ => to,
    };

/// A known place (city, port, industrial zone) with an approximate position (about 1 km).
class PlaceGeo {
  const PlaceGeo(this.name, this.lat, this.lng);

  static PlaceGeo? tryParse(Object? j) {
    if (j is! Map || j['lat'] is! num || j['lng'] is! num) return null;
    return PlaceGeo((j['name'] ?? '').toString(), (j['lat'] as num).toDouble(), (j['lng'] as num).toDouble());
  }

  final String name;
  final double lat;
  final double lng;
}

class DriverTrip {
  const DriverTrip({
    required this.code,
    required this.fromPlace,
    required this.toPlace,
    this.cargo = '',
    this.tons,
    this.plate = '',
    required this.status,
    required this.stage,
    this.next,
    this.cancelled = false,
    this.waitingClient = false,
    this.canPod = false,
    this.pod = 0,
    this.startDate,
    this.custody = 0,
    this.tipTotal = 0,
    this.liveLat,
    this.liveLng,
    this.liveAgeMin,
    this.path = const [],
    this.fromGeo,
    this.toGeo,
  });

  factory DriverTrip.fromJson(Map j) => DriverTrip(
        code: j['code'].toString(),
        fromPlace: (j['from_place'] ?? '').toString(),
        toPlace: (j['to_place'] ?? '').toString(),
        cargo: (j['cargo'] ?? '').toString(),
        tons: (j['tons'] as num?)?.toDouble(),
        plate: (j['plate'] ?? '').toString(),
        status: (j['status'] ?? '').toString(),
        stage: (j['stage'] as num?)?.toInt() ?? -1,
        next: j['next'] as String?,
        cancelled: j['cancelled'] == true,
        waitingClient: j['waiting_client'] == true,
        canPod: j['can_pod'] == true,
        pod: (j['pod'] as num?)?.toInt() ?? 0,
        startDate: j['start_date'] as String?,
        custody: j['money'] is Map ? _n((j['money'] as Map)['custody']) : 0,
        tipTotal: j['money'] is Map ? _n((j['money'] as Map)['tip_total']) : 0,
        liveLat: j['live'] is Map ? ((j['live'] as Map)['lat'] as num?)?.toDouble() : null,
        liveLng: j['live'] is Map ? ((j['live'] as Map)['lng'] as num?)?.toDouble() : null,
        liveAgeMin: j['live'] is Map ? ((j['live'] as Map)['age_min'] as num?)?.toInt() : null,
        fromGeo: PlaceGeo.tryParse(j['from_geo']),
        toGeo: PlaceGeo.tryParse(j['to_geo']),
        path: [
          for (final p in (j['path'] as List? ?? const []))
            if (p is List && p.length >= 2 && p[0] is num && p[1] is num) ((p[0] as num).toDouble(), (p[1] as num).toDouble()),
        ],
      );

  final String code;
  final String fromPlace;
  final String toPlace;
  final String cargo;
  final double? tons;
  final String plate;
  final String status;

  /// Index in [driverStages], -1 when the server status is something else.
  final int stage;
  final String? next;
  final bool cancelled;

  /// The client hasn't approved the truck yet; the server refuses to move on.
  final bool waitingClient;
  final bool canPod;
  final int pod;
  final String? startDate;

  /// Custody (part of the truck's account) and tips on this trip, from the server. Never a price.
  final double custody;
  final double tipTotal;

  /// Last point the app sent from this phone, and how many minutes ago.
  final double? liveLat;
  final double? liveLng;
  final int? liveAgeMin;

  /// The path driven so far as (lat, lng) pairs.
  final List<(double, double)> path;

  /// Approximate position of the pickup and the drop-off, when the server knows the place name.
  final PlaceGeo? fromGeo;
  final PlaceGeo? toGeo;

  String get routeAr => '$fromPlace ← $toPlace';
  double get progress => stage < 0 ? 0 : stage / (driverStages.length - 1);
}

class DriverHome {
  const DriverHome({
    required this.name,
    this.company = '',
    this.whatsapp = '',
    this.every = const Duration(seconds: 20),
    this.current,
    this.history = const [],
    this.total = 0,
    this.month = 0,
    this.compliance = const [],
    this.savedAt,
  });

  /// Builds the screen model from the server's `driver/home` answer.
  factory DriverHome.fromJson(Map j, {DateTime? savedAt}) {
    final d = (j['driver'] as Map?) ?? const {};
    final stats = (j['stats'] as Map?) ?? const {};
    return DriverHome(
      name: (d['name'] ?? '').toString(),
      company: (j['company'] ?? '').toString(),
      whatsapp: (j['whatsapp'] ?? '').toString(),
      every: Duration(seconds: (j['every'] as num?)?.toInt() ?? 20),
      current: j['current'] is Map ? DriverTrip.fromJson(j['current'] as Map) : null,
      history: [for (final t in (j['history'] as List? ?? const [])) DriverTrip.fromJson(t as Map)],
      total: (stats['total'] as num?)?.toInt() ?? 0,
      month: (stats['month'] as num?)?.toInt() ?? 0,
      compliance: [for (final c in (j['compliance'] as List? ?? const [])) if (c is Map) DocAlert.fromJson(c)],
      savedAt: savedAt,
    );
  }

  final String name;
  final String company;

  /// Emergency WhatsApp number from the admin's settings.
  final String whatsapp;

  /// How often the server wants location points.
  final Duration every;
  final DriverTrip? current;
  final List<DriverTrip> history;
  final int total;
  final int month;

  /// Documents that are expired or ending soon (inform and review, never a block).
  final List<DocAlert> compliance;

  /// Set when this is the copy saved on the phone because the server was unreachable.
  final DateTime? savedAt;
  bool get isStale => savedAt != null;
}

/// A document of the driver or his truck that is expired or about to expire.
class DocAlert {
  const DocAlert({required this.what, required this.exp, required this.days});

  factory DocAlert.fromJson(Map j) => DocAlert(what: (j['what'] ?? '').toString(), exp: (j['exp'] ?? '').toString(), days: (j['days'] as num?)?.toInt() ?? 0);

  final String what;
  final String exp;
  final int days;
  bool get expired => days < 0;
}

class TrackPoint {
  const TrackPoint({required this.lat, required this.lng, this.accuracy, this.speedMps, required this.at});

  final double lat;
  final double lng;
  final double? accuracy;
  final double? speedMps;
  final DateTime at;

  Map<String, Object?> toJson() =>
      {'lat': lat, 'lng': lng, 'acc': accuracy, 'speed': speedMps, 't': at.millisecondsSinceEpoch};
}

/// One trip's custody and tips, as `driver/money` returns them. No trip prices.
class DriverMoneyTrip {
  DriverMoneyTrip(Map j)
      : code = (j['code'] ?? '').toString(),
        date = (j['date'] ?? '').toString(),
        route = (j['route'] ?? '').toString(),
        status = (j['status'] ?? '').toString(),
        custody = _n(j['custody']),
        tipClient = _n(j['tip_client']),
        tipCompany = _n(j['tip_company']),
        tipTotal = _n(j['tip_total']);

  final String code;
  final String date;
  final String route;
  final String status;

  /// Custody is part of the truck's account, not the driver's wage.
  final double custody;
  final double tipClient;
  final double tipCompany;
  final double tipTotal;
}

class DriverMoney {
  DriverMoney(Map j)
      : trips = [for (final t in (j['trips'] as List? ?? const [])) DriverMoneyTrip(t as Map)],
        custody = _n((j['totals'] as Map?)?['custody']),
        tipClient = _n((j['totals'] as Map?)?['tip_client']),
        tipCompany = _n((j['totals'] as Map?)?['tip_company']),
        tipTotal = _n((j['totals'] as Map?)?['tip_total']),
        note = (j['note'] ?? '').toString();

  final List<DriverMoneyTrip> trips;
  final double custody;
  final double tipClient;
  final double tipCompany;
  final double tipTotal;

  /// Server wording about what this screen does and does not include.
  final String note;
}

double _n(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;

/// What the server answers to an emergency: the incident code and the company's emergency number.
class SosReceipt {
  const SosReceipt({required this.code, this.phone = ''});

  final String code;
  final String phone;
}

abstract class DriverService {
  /// Sends an emergency to operations with the last known position. Throws when it did not reach the server.
  Future<SosReceipt> sos(String reason, {double? lat, double? lng, String note = ''});

  /// Custody and tips per trip (no prices). Optional ISO date range.
  Future<DriverMoney> money({String? from, String? to});

  Future<DriverHome> home();

  /// Moves the current trip to [to] (must be the trip's `next`).
  Future<void> advance(String to);

  /// Sends buffered points. [trip] is the code of the trip being shared ('' when the app
  /// knows of none). Returns [UploadOutcome.tripCompleted] or [UploadOutcome.noTrip] only
  /// on the server's explicit `ended` answer; errors are thrown.
  Future<UploadOutcome> sendPoints(List<TrackPoint> points, {String trip = ''});

  /// Uploads a delivery-proof photo or PDF; returns the trip's proof count.
  Future<int> uploadPod(String tripCode, String fileName, List<int> bytes);
}

class HttpDriverService implements DriverService {
  HttpDriverService(this.api);

  final ApiClient api;

  static const _cacheKey = 'diziel_cache_driver_home';

  @override
  Future<DriverHome> home() async {
    try {
      final j = await api.get('driver/home') as Map;
      await api.cacheWrite(_cacheKey, jsonEncode({'at': DateTime.now().toIso8601String(), 'data': j}));
      return DriverHome.fromJson(j);
    } on ApiException {
      rethrow; // the server answered (not signed in, not a driver...): never show an old copy for that
    } on AuthException {
      // No connection: show the last copy saved on the phone, marked as old.
      final raw = await api.cacheRead(_cacheKey);
      if (raw != null) {
        try {
          final m = jsonDecode(raw) as Map;
          return DriverHome.fromJson(m['data'] as Map, savedAt: DateTime.tryParse('${m['at']}') ?? DateTime.now());
        } catch (_) {}
      }
      rethrow;
    }
  }

  @override
  Future<SosReceipt> sos(String reason, {double? lat, double? lng, String note = ''}) async {
    final r = await api.post('driver/sos', {'reason': reason, if (lat != null) 'lat': lat, if (lng != null) 'lng': lng, if (note.isNotEmpty) 'note': note}) as Map;
    return SosReceipt(code: (r['code'] ?? '').toString(), phone: (r['whatsapp'] ?? '').toString());
  }

  @override
  Future<DriverMoney> money({String? from, String? to}) async {
    final q = [if (from != null) 'from=$from', if (to != null) 'to=$to'].join('&');
    return DriverMoney(await api.get(q.isEmpty ? 'driver/money' : 'driver/money?$q') as Map);
  }

  @override
  Future<void> advance(String to) => api.post('driver/status', {'to': to});

  @override
  Future<UploadOutcome> sendPoints(List<TrackPoint> points, {String trip = ''}) async {
    final r = await api.post('driver/points', {'points': [for (final p in points) p.toJson()], 'trip': trip}) as Map;
    return uploadOutcomeFrom(r);
  }

  @override
  Future<int> uploadPod(String tripCode, String fileName, List<int> bytes) async {
    final r = await api.post('driver/pod', {'code': tripCode, 'name': fileName, 'data': base64Encode(bytes)}) as Map;
    return (r['pod'] as num?)?.toInt() ?? 0;
  }
}

/// In-memory trip for development builds without a server.
class MockDriverService implements DriverService {
  MockDriverService({this.latency = const Duration(milliseconds: 300)});

  final Duration latency;
  int _stage = 0;
  int _pod = 0;
  final sent = <TrackPoint>[];
  final sosSent = <String>[];

  DriverTrip get _trip => DriverTrip(
        code: 'OP-0001',
        fromPlace: 'الإسكندرية (ميناء الدخيلة)',
        toPlace: 'العاشر من رمضان',
        cargo: 'سيراميك',
        tons: 18.5,
        plate: 'ط ب ر 1234',
        status: driverStages[_stage],
        stage: _stage,
        next: _stage < driverStages.length - 1 ? driverStages[_stage + 1] : null,
        canPod: _stage == driverStages.length - 1,
        pod: _pod,
      );

  @override
  Future<DriverHome> home() async {
    await Future<void>.delayed(latency);
    return DriverHome(name: 'سائق تجريبي', company: 'ديزل', current: _trip, total: 42, month: 6);
  }

  @override
  Future<SosReceipt> sos(String reason, {double? lat, double? lng, String note = ''}) async {
    await Future<void>.delayed(latency);
    sosSent.add(reason);
    return const SosReceipt(code: 'IC-0001');
  }

  @override
  Future<DriverMoney> money({String? from, String? to}) async {
    await Future<void>.delayed(latency);
    return DriverMoney({
      'trips': [
        {'code': 'OP-0001', 'date': '2026-11-20', 'route': 'الإسكندرية ← العاشر من رمضان', 'status': 'تم التسليم', 'custody': 1500, 'tip_client': 100, 'tip_company': 50, 'tip_total': 150},
      ],
      'totals': {'custody': 1500, 'tip_client': 100, 'tip_company': 50, 'tip_total': 150},
      'note': 'العهدة جزء من حساب العربية مش أجرتك، والإكرامية بتتسجّل على الرحلة.',
    });
  }

  @override
  Future<void> advance(String to) async {
    await Future<void>.delayed(latency);
    if (_trip.next != to) throw const ApiException('الرحلة اتحدّثت من مكان تاني. حدّث الصفحة.', 400, {});
    _stage++;
  }

  @override
  Future<UploadOutcome> sendPoints(List<TrackPoint> points, {String trip = ''}) async {
    sent.addAll(points);
    return UploadOutcome.accepted;
  }

  @override
  Future<int> uploadPod(String tripCode, String fileName, List<int> bytes) async {
    await Future<void>.delayed(latency);
    return ++_pod;
  }
}
