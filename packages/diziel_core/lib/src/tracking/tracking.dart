import 'dart:async';
import 'dart:math';

import 'package:latlong2/latlong.dart';

/// Where one vehicle is right now, as the server sends it. Every role gets
/// only the vehicles in its own scope (client: its trips, owner: its trucks,
/// agent: its fleet, staff: all); the server filters, not the app.
class VehiclePosition {
  const VehiclePosition({
    required this.tripCode,
    required this.plate,
    required this.driverName,
    required this.route,
    required this.position,
    required this.speedKmh,
    required this.progress,
    required this.updatedAt,
    required this.stageAr,
  });

  final String tripCode;
  final String plate;
  final String driverName;
  final String route;
  final LatLng position;
  final double speedKmh;

  /// 0..1 along the route.
  final double progress;
  final DateTime updatedAt;
  final String stageAr;

  Duration get sinceUpdate => DateTime.now().difference(updatedAt);

  /// Tracking counts as lost after 5 minutes without a ping (spec §9.1).
  bool get isStale => sinceUpdate > const Duration(minutes: 5);
}

abstract class TrackingService {
  Stream<List<VehiclePosition>> watch();
}

class _Route {
  const _Route(this.code, this.plate, this.driver, this.name, this.points, this.offset);
  final String code;
  final String plate;
  final String driver;
  final String name;
  final List<LatLng> points;
  final double offset;
}

/// Simulated trucks moving along real Egyptian corridors, for development
/// until the driver app streams real positions.
class MockTrackingService implements TrackingService {
  MockTrackingService({this.tick = const Duration(seconds: 3)});

  final Duration tick;

  static const _routes = [
    _Route('TRP-4CC972', 'أ ب ج 4821', 'محمود', 'الإسكندرية ← القاهرة', [
      LatLng(31.200, 29.918), LatLng(30.900, 30.200), LatLng(30.500, 30.650), LatLng(30.200, 31.050), LatLng(30.044, 31.236),
    ], 0.2),
    _Route('TRP-7K3QM9', 'س ص ع 9104', 'سيد', 'القاهرة ← أسيوط', [
      LatLng(30.044, 31.236), LatLng(29.600, 31.200), LatLng(29.070, 31.100), LatLng(28.100, 30.750), LatLng(27.180, 31.183),
    ], 0.55),
    _Route('TRP-9X2H4T', 'ن ص ر 1234', 'أحمد', 'العين السخنة ← العاشر من رمضان', [
      LatLng(29.600, 32.330), LatLng(29.900, 32.050), LatLng(30.150, 31.850), LatLng(30.300, 31.740),
    ], 0.75),
  ];

  @override
  Stream<List<VehiclePosition>> watch() async* {
    var step = 0;
    while (true) {
      yield [for (final r in _routes) _positionOf(r, step)];
      step++;
      await Future<void>.delayed(tick);
    }
  }

  VehiclePosition _positionOf(_Route r, int step) {
    final progress = (r.offset + step * 0.004) % 1.0;
    final segments = r.points.length - 1;
    final x = progress * segments;
    final i = min(x.floor(), segments - 1);
    final t = x - i;
    final a = r.points[i], b = r.points[i + 1];
    final pos = LatLng(a.latitude + (b.latitude - a.latitude) * t, a.longitude + (b.longitude - a.longitude) * t);
    return VehiclePosition(
      tripCode: r.code,
      plate: r.plate,
      driverName: r.driver,
      route: r.name,
      position: pos,
      speedKmh: 60 + 25 * sin(step / 3 + r.offset * 10),
      progress: progress,
      updatedAt: DateTime.now(),
      stageAr: progress < 0.05 ? 'في نقطة التحميل' : progress > 0.95 ? 'وصلت التسليم' : 'في الطريق',
    );
  }
}
