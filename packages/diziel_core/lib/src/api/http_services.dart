import 'dart:async';

import 'package:latlong2/latlong.dart';

import '../tracking/tracking.dart';
import 'api_client.dart';

/// Lists the admin maintains in diziel.app settings.
abstract class CatalogService {
  /// The admin's "أنواع الشاحنات" list; new types appear without an app update.
  Future<List<String>> truckTypes();
}

class HttpCatalogService implements CatalogService {
  HttpCatalogService(this.api);

  final ApiClient api;
  List<String>? _cache;

  @override
  Future<List<String>> truckTypes() async => _cache ??= [
        for (final t in ((await api.get('public') as Map)['truck_types'] as List? ?? const []))
          if (!belowJumbo.contains(t.toString().trim())) t.toString(),
      ];
}

/// Diziel serves Jumbo trucks and above only (owner's rule), so smaller types
/// the server list still carries are never offered in the apps.
const belowJumbo = {'دينا', 'نقل ربع', 'ربع نقل', 'نص نقل', 'نصف نقل', 'بيك أب', 'بيكاب'};

class StaticCatalogService implements CatalogService {
  const StaticCatalogService(this.types);

  final List<String> types;

  @override
  Future<List<String>> truckTypes() async => types;
}

/// Live positions of the user's own active shipments from diziel.app. The
/// server decides what each account may see (map permission, active trips
/// only); the app just polls every 20 seconds, like the website.
class HttpTrackingService implements TrackingService {
  HttpTrackingService(this.api, {this.path = 'portal/home', this.every = const Duration(seconds: 20)});

  final ApiClient api;
  final String path;
  final Duration every;

  late String _path = path;

  /// Agents have no portal page without a client role and drivers have none at all:
  /// on 403 move on to the agent's tracking list, then the driver page.
  ///
  /// **`agent/tracking` مش مخدوم على السيرفر** (اللي موجود `tracking/...` العامة
  /// بتاعة روابط المتابعة، `track.js:104`). سايبينه في السلسلة زي ما هو، بس
  /// الـ404 بيروح للخطوة اللي بعده بدل ما يوقّف المتابعة — من غيره الوكيل كان
  /// بياخد 404 وخلاص بدل ما ينزل على `driver/home`.
  static const _fallbacks = ['agent/tracking', 'driver/home'];

  Future<Map> _home() async {
    while (true) {
      try {
        return await api.get(_path) as Map;
      } on ApiException catch (e) {
        final i = _fallbacks.indexOf(_path);
        // 403 = مش دوره، 404 = المسار نفسه مش مخدوم (agent/tracking).
        if ((e.status != 403 && e.status != 404) || i == _fallbacks.length - 1) rethrow;
        _path = _fallbacks[i + 1];
      }
    }
  }

  @override
  Stream<List<VehiclePosition>> watch() async* {
    while (true) {
      try {
        final home = await _home();
        final ships = [...?(home['shipments'] as List?), ...?(home['trips'] as List?), if (home['current'] != null) home['current']];
        yield [
          for (final s in ships.cast<Map>())
            if (s['live'] is Map)
              VehiclePosition(
                tripCode: s['code'].toString(),
                plate: (s['plate'] ?? '').toString(),
                driverName: (s['driver_name'] ?? '').toString(),
                route: '${s['from_place'] ?? ''} ← ${s['to_place'] ?? ''}',
                position: LatLng((s['live']['lat'] as num).toDouble(), (s['live']['lng'] as num).toDouble()),
                speedKmh: ((s['live']['speed'] as num?) ?? 0).toDouble() * 3.6,
                progress: 0,
                updatedAt: DateTime.tryParse((s['live']['at'] ?? '').toString()) ?? DateTime.now(),
                stageAr: (s['status'] ?? '').toString(),
              ),
        ];
      } catch (_) {
        yield const [];
      }
      await Future<void>.delayed(every);
    }
  }
}
