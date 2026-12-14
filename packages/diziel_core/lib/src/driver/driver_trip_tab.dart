import '../widgets/ar_time.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../tracking/egypt_map.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app/services.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';
import 'driver_service.dart';

/// The driver's "رحلتي" tab: his trip status, the path he has driven on a map,
/// and one-tap navigation to the pickup and the drop-off in the phone's maps app.
/// The server has no coordinates for the place names, so the destination is
/// handed to the maps app as text instead of being drawn on our own map.
class DriverTripTab extends StatefulWidget {
  const DriverTripTab({super.key, this.onFaceCapture});

  /// بيتفتح لما السواق يضغط «تصوير وش السواق». التطبيق هو اللي بيحدد الشاشة.
  final VoidCallback? onFaceCapture;

  @override
  State<DriverTripTab> createState() => _DriverTripTabState();
}

class _DriverTripTabState extends State<DriverTripTab> {
  Future<DriverHome>? _home;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _home ??= ServicesScope.of(context).driver.home();
  }

  Future<void> _reload() async {
    final next = ServicesScope.of(context).driver.home();
    setState(() => _home = next);
    try {
      await next;
    } catch (_) {}
  }

  Future<void> _navigate(String place) async {
    final uri = Uri.https('www.google.com', '/maps/dir/', {'api': '1', 'destination': place, 'travelmode': 'driving'});
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication).catchError((_) => false);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('ما قدرناش نفتح الخرائط. افتحها واكتب اسم المكان.')));
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<DriverHome>(
        future: _home,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError || snap.data == null) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  const Text('مش قادرين نحمّل رحلتك. اتأكد من النت.', textAlign: TextAlign.center),
                  const SizedBox(height: 12),
                  OutlinedButton(onPressed: _reload, child: const Text('جرّب تاني')),
                ]),
              ),
            );
          }
          final home = snap.data!;
          final trip = home.current;
          if (trip == null) {
            return RefreshIndicator(
              onRefresh: _reload,
              child: ListView(padding: const EdgeInsets.all(DzSpace.lg), children: const [
                DzEmptyState(
                  icon: Icons.route_outlined,
                  title: 'مفيش رحلة دلوقتي',
                  line: 'أول ما الشركة توافق على رحلة ليك هتظهر هنا بمسارها وحالتها.',
                ),
              ]),
            );
          }
          return _TripView(trip: trip, stale: home.isStale, onRefresh: _reload, onNavigate: _navigate, onFaceCapture: widget.onFaceCapture);
        },
      );
}

class _TripView extends StatelessWidget {
  const _TripView({required this.trip, required this.stale, required this.onRefresh, required this.onNavigate, this.onFaceCapture});

  final DriverTrip trip;
  final bool stale;
  final Future<void> Function() onRefresh;
  final void Function(String place) onNavigate;
  final VoidCallback? onFaceCapture;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final path = [for (final p in trip.path) LatLng(p.$1, p.$2)];
    final here = trip.liveLat != null && trip.liveLng != null ? LatLng(trip.liveLat!, trip.liveLng!) : (path.isEmpty ? null : path.last);
    final from = trip.fromGeo == null ? null : LatLng(trip.fromGeo!.lat, trip.fromGeo!.lng);
    final to = trip.toGeo == null ? null : LatLng(trip.toGeo!.lat, trip.toGeo!.lng);
    final fit = [if (from != null) from, if (to != null) to, if (here != null) here];
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (stale)
            const Card(child: ListTile(leading: Icon(Icons.cloud_off), title: Text('مفيش نت. ده آخر شكل محفوظ للرحلة'))),
          Row(children: [
            Directionality(textDirection: TextDirection.ltr, child: Text(trip.code, style: const TextStyle(fontWeight: FontWeight.w800))),
            const Spacer(),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              decoration: BoxDecoration(color: trip.next == null ? DzColors.success : DzColors.ink, borderRadius: BorderRadius.circular(20)),
              child: Text(trip.status, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
            ),
          ]),
          const SizedBox(height: 8),
          Text(trip.routeAr, style: theme.textTheme.titleMedium),
          Text([if (trip.cargo.isNotEmpty) trip.cargo, if (trip.tons != null) '${trip.tons} طن', if (trip.plate.isNotEmpty) trip.plate].join(' · ')),
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox(
              height: 280,
              child: FlutterMap(
                // One finger scrolls the page; the map only zooms with pinch or double tap, so it never traps the scroll.
                options: MapOptions(
                  initialCenter: here ?? const LatLng(29.6, 31.2),
                  initialZoom: here == null ? 6.2 : 11,
                  initialCameraFit: fit.length >= 2 ? CameraFit.coordinates(coordinates: fit, padding: const EdgeInsets.all(40), maxZoom: 12) : null,
                  interactionOptions: const InteractionOptions(flags: InteractiveFlag.pinchZoom | InteractiveFlag.doubleTapZoom),
                ),
                children: [
                  EgyptBaseLayers.tiles(),
                  if (path.length > 1) PolylineLayer(polylines: [Polyline(points: path, strokeWidth: 4, color: DzColors.blue)]),
                  MarkerLayer(markers: [
                    if (from != null) Marker(point: from, width: 40, height: 40, child: const Icon(Icons.trip_origin, size: 30, color: DzColors.success)),
                    if (to != null) Marker(point: to, width: 44, height: 44, alignment: Alignment.topCenter, child: const Icon(Icons.location_on, size: 40, color: DzColors.pinClient)),
                    if (here != null) Marker(point: here, width: 44, height: 44, child: const Icon(Icons.local_shipping, size: 36, color: DzColors.pinTruck)),
                  ]),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          if (from != null || to != null)
            Text(
              '${[if (from != null) 'أخضر: التحميل (${trip.fromGeo!.name})', if (to != null) 'برتقالي: التسليم (${trip.toGeo!.name})'].join(' · ')}. الأماكن تقريبية.',
              style: theme.textTheme.bodySmall?.copyWith(color: DzColors.muted),
            ),
          Text(
            here == null
                ? 'لسه ما بعتّش موقعك. اضغط "جاهز للشغل" من الرئيسية عشان مسارك يتسجّل ويظهر هنا.'
                : (trip.liveAgeMin == null ? 'ده آخر موقع اتبعت.' : (trip.liveAgeMin! <= 1 ? 'موقعك متحدّث دلوقتي.' : 'آخر موقع اتبعت ${arAgo(Duration(minutes: trip.liveAgeMin!))}.')),
            style: theme.textTheme.bodySmall?.copyWith(color: DzColors.muted),
          ),
          const SizedBox(height: 16),
          Row(children: [
            Expanded(child: OutlinedButton.icon(onPressed: trip.fromPlace.isEmpty ? null : () => onNavigate(trip.fromPlace), icon: const Icon(Icons.trip_origin), label: const Text('للتحميل'))),
            const SizedBox(width: 8),
            Expanded(child: FilledButton.icon(onPressed: trip.toPlace.isEmpty ? null : () => onNavigate(trip.toPlace), icon: const Icon(Icons.navigation), label: const Text('للتسليم'))),
          ]),
          if (onFaceCapture != null) ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: onFaceCapture,
              icon: const Icon(Icons.face_retouching_natural),
              label: const Text('تصوير وش السواق'),
            ),
          ],
          const SizedBox(height: 16),
          Text('مراحل الرحلة', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          for (var i = 0; i < driverStages.length; i++)
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              leading: Icon(
                i < trip.stage ? Icons.check_circle : (i == trip.stage ? Icons.radio_button_checked : Icons.radio_button_unchecked),
                color: i <= trip.stage ? DzColors.success : DzColors.muted,
              ),
              title: Text(driverStages[i], style: TextStyle(fontWeight: i == trip.stage ? FontWeight.w800 : null)),
            ),
          if (trip.waitingClient)
            const Padding(padding: EdgeInsets.only(top: 8), child: Text('مستنيين العميل يوافق على العربية. استنى تعليمات الشركة.', style: TextStyle(color: DzColors.danger))),
          const SizedBox(height: 8),
          Text('تحديث المرحلة من الشاشة الرئيسية.', style: theme.textTheme.bodySmall?.copyWith(color: DzColors.muted)),
        ],
      ),
    );
  }
}

