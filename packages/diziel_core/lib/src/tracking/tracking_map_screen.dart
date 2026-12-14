import '../widgets/ar_time.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../app/services.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';
import '../widgets/common.dart';
import 'egypt_map.dart';
import 'tracking.dart';

/// Live map of the vehicles in the user's scope, refreshed as positions
/// arrive. Viewers never need a location permission themselves.
class TrackingMapView extends StatefulWidget {
  const TrackingMapView({super.key});

  @override
  State<TrackingMapView> createState() => _TrackingMapViewState();
}

class _TrackingMapViewState extends State<TrackingMapView> {
  final _map = MapController();
  String? _selected;
  Stream<List<VehiclePosition>>? _stream;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // One subscription for the widget's life; rebuilds must not restart it.
    _stream ??= ServicesScope.of(context).tracking.watch().asBroadcastStream();
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<VehiclePosition>>(
      stream: _stream,
      builder: (context, snap) {
        final vehicles = snap.data ?? const [];
        final selected = vehicles.where((v) => v.tripCode == _selected).firstOrNull;
        return Stack(
          children: [
            FlutterMap(
              mapController: _map,
              options: MapOptions(
                // 6.6 keeps the whole viewport inside the Egypt bounds, so no
                // empty band shows above the tiles on a 390px phone.
                initialCenter: const LatLng(26.9, 30.3),
                initialZoom: 6.6,
                minZoom: 5,
                cameraConstraint: EgyptBaseLayers.cameraConstraint,
              ),
              children: [
                EgyptBaseLayers.tiles(),
                MarkerLayer(markers: [
                  for (final v in vehicles)
                    Marker(
                      point: v.position,
                      width: 46,
                      height: 46,
                      child: GestureDetector(
                        onTap: () => setState(() => _selected = v.tripCode),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 300),
                          decoration: BoxDecoration(
                            color: v.isStale ? DzColors.warning : (v.tripCode == _selected ? DzColors.brandLight : DzColors.pinTruck),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white, width: 3),
                            boxShadow: const [BoxShadow(blurRadius: 6, color: Colors.black26)],
                          ),
                          child: const Icon(Icons.local_shipping, color: Colors.white, size: 22),
                        ),
                      ),
                    ),
                ]),
                EgyptBaseLayers.attribution,
              ],
            ),
            if (snap.hasData && vehicles.isEmpty)
              const Positioned(
                left: 12,
                right: 12,
                top: 12,
                child: Card(
                  child: DzEmptyState(
                    icon: Icons.local_shipping_outlined,
                    title: 'مفيش شحنات بتتحرك دلوقتي',
                    line: 'أول ما عربية تبدأ رحلتك، هتظهر هنا ومكانها بيتحدّث لوحده.',
                    compact: true,
                  ),
                ),
              ),
            Positioned(
              left: 12,
              right: 12,
              bottom: 12,
              child: selected != null
                  ? _VehicleCard(v: selected, onClose: () => setState(() => _selected = null))
                  : SizedBox(
                      height: 92,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: vehicles.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 8),
                        itemBuilder: (context, i) {
                          final v = vehicles[i];
                          return SizedBox(
                            width: 230,
                            child: Card(
                              child: InkWell(
                                onTap: () {
                                  setState(() => _selected = v.tripCode);
                                  _map.move(v.position, 8);
                                },
                                child: Padding(
                                  padding: const EdgeInsets.all(10),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(v.route, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800)),
                                      Text('${v.stageAr} · ${v.speedKmh.round()} كم/س'),
                                      LinearProgressIndicator(value: v.progress, color: DzColors.success, backgroundColor: DzColors.border),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
            ),
          ],
        );
      },
    );
  }
}

class _VehicleCard extends StatelessWidget {
  const _VehicleCard({required this.v, required this.onClose});

  final VehiclePosition v;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(children: [
                Expanded(child: Text(v.route, style: Theme.of(context).textTheme.titleMedium)),
                CodeText(v.tripCode),
                IconButton(onPressed: onClose, icon: const Icon(Icons.close)),
              ]),
              Text('السائق: ${v.driverName} · اللوحة: ${v.plate}'),
              Text('${v.stageAr} · ${v.speedKmh.round()} كم/س · قطع ${(v.progress * 100).round()}% من الطريق'),
              Text(v.isStale ? 'آخر موقع ${arAgo(v.sinceUpdate)}' : 'متحدث دلوقتي',
                  style: TextStyle(color: v.isStale ? DzColors.danger : DzColors.success, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              LinearProgressIndicator(value: v.progress, minHeight: 8, color: DzColors.success, backgroundColor: DzColors.border),
            ],
          ),
        ),
      );
}
