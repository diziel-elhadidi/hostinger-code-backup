import '../widgets/ar_time.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../tracking/egypt_map.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/portal_service.dart';
import '../app/services.dart';
import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';
import '../widgets/common.dart';
import 'transfer_screen.dart';

String _fmt(double v) => v == v.roundToDouble() ? '${v.toInt()}' : v.toStringAsFixed(2);

/// The client's trips as cards: tap one to follow it.
class ClientShipmentsCard extends StatelessWidget {
  const ClientShipmentsCard({super.key, required this.home});

  final PortalHome home;

  @override
  Widget build(BuildContext context) {
    final trips = [...home.shipments]..sort((a, b) => (a.stage >= 3 ? 1 : 0).compareTo(b.stage >= 3 ? 1 : 0));
    if (trips.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('رحلاتك', style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 8),
      for (final s in trips.take(10))
        Card(
          child: ListTile(
            title: Text(s.routeAr),
            subtitle: Text([s.status, if (s.cargo.isNotEmpty) s.cargo, if (s.plate.isNotEmpty) 'لوحة ${s.plate}'].join(' · ')),
            trailing: const Icon(Icons.chevron_left),
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ShipmentScreen(code: s.code))),
          ),
        ),
    ]);
  }
}

/// Full follow-up of one trip for the client: status, stages with times, truck and driver, the route on the map,
/// delivery proof, the price breakdown (when allowed) and a public status link.
class ShipmentScreen extends StatefulWidget {
  const ShipmentScreen({super.key, required this.code});

  final String code;

  @override
  State<ShipmentScreen> createState() => _ShipmentScreenState();
}

class _ShipmentScreenState extends State<ShipmentScreen> {
  Future<ShipmentDetail>? _data;

  PortalService get _portal => ServicesScope.of(context).portal;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _data ??= _portal.shipment(widget.code);
  }

  void _reload() => setState(() => _data = _portal.shipment(widget.code));

  Future<void> _share() async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      final link = await _portal.shareLink(widget.code);
      await Clipboard.setData(ClipboardData(text: link.url));
      messenger.showSnackBar(const SnackBar(content: Text('اتنسخ رابط المتابعة. أي حد معاه الرابط يشوف حالة الرحلة بس.')));
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    }
  }

  Future<void> _stopShare() async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await _portal.stopSharing(widget.code);
      messenger.showSnackBar(const SnackBar(content: Text('اتوقفت كل روابط المتابعة المفتوحة.')));
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    }
  }

  Future<void> _call(String phone) async {
    final ok = await launchUrl(Uri(scheme: 'tel', path: phone)).catchError((_) => false);
    if (!ok && mounted) showError(context, 'ما قدرناش نفتح الاتصال. الرقم: $phone');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.code)),
        body: FutureBuilder<ShipmentDetail>(
          future: _data,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) {
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text(snap.error is AuthException ? (snap.error as AuthException).messageAr : 'ما قدرناش نحمّل الرحلة.', textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    OutlinedButton(onPressed: _reload, child: const Text('جرّب تاني')),
                  ]),
                ),
              );
            }
            return _body(context, snap.data!);
          },
        ),
      );

  Widget _body(BuildContext context, ShipmentDetail s) {
    final theme = Theme.of(context);
    final path = [for (final p in s.path) LatLng(p.$1, p.$2)];
    final here = s.liveLat != null && s.liveLng != null ? LatLng(s.liveLat!, s.liveLng!) : null;
    final from = s.fromGeo == null ? null : LatLng(s.fromGeo!.lat, s.fromGeo!.lng);
    final to = s.toGeo == null ? null : LatLng(s.toGeo!.lat, s.toGeo!.lng);
    final fit = [if (from != null) from, if (to != null) to, if (here != null) here];
    final showMap = fit.isNotEmpty || path.length > 1;
    final stages = s.stages;
    return RefreshIndicator(
      onRefresh: () async => _reload(),
      child: ListView(padding: const EdgeInsets.all(16), children: [
        Row(children: [
          Expanded(child: Text(s.routeAr, style: theme.textTheme.titleLarge)),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            decoration: BoxDecoration(color: s.cancelled ? DzColors.danger : (s.stage >= 3 ? DzColors.success : DzColors.ink), borderRadius: BorderRadius.circular(20)),
            child: Text(s.cancelled ? 'ملغاة' : s.status, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
          ),
        ]),
        const SizedBox(height: 4),
        if (s.remaining != null && s.remaining! > 0) ...[
          const SizedBox(height: 12),
          Card(
            color: DzColors.warning.withValues(alpha: .10),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('المتبقي ${_fmt(s.remaining!)} ج.م', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                const SizedBox(height: 4),
                const Text('تحويل بنكي أو إنستاباي أو فودافون كاش، وبعدها الحسابات بتأكد المبلغ.', style: TextStyle(height: 1.5)),
                const SizedBox(height: 10),
                FilledButton.icon(
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => TransferScreen(operation: widget.code, subtitle: s.routeAr),
                  )),
                  icon: const Icon(Icons.account_balance_outlined),
                  label: const Text('ادفع'),
                ),
              ]),
            ),
          ),
        ],
        const SizedBox(height: 4),
        Text([if (s.cargo.isNotEmpty) s.cargo, if (s.tons != null) '${_fmt(s.tons!)} طن', if (s.startDate.isNotEmpty) 'بدأت ${s.startDate}'].join(' · ')),
        if (showMap) ...[
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox(
              height: 260,
              child: FlutterMap(
                options: MapOptions(
                  initialCenter: here ?? from ?? to ?? const LatLng(29.6, 31.2),
                  initialZoom: 8,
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
          const SizedBox(height: 6),
          Text(
            [
              if (from != null) 'أخضر: التحميل',
              if (to != null) 'برتقالي: التسليم',
              'الأماكن تقريبية',
              if (here != null) (s.liveAgeMin == null || s.liveAgeMin! <= 1 ? 'العربية متحدّثة دلوقتي' : 'آخر موقع ${arAgo(Duration(minutes: s.liveAgeMin!))}'),
            ].join(' · '),
            style: theme.textTheme.bodySmall?.copyWith(color: DzColors.muted),
          ),
        ],
        const SizedBox(height: 16),
        Text('مراحل الرحلة', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        for (var i = 0; i < stages.length; i++)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            leading: Icon(i < s.stage ? Icons.check_circle : (i == s.stage ? Icons.radio_button_checked : Icons.radio_button_unchecked), color: i <= s.stage ? DzColors.success : DzColors.muted),
            title: Text(stages[i], style: TextStyle(fontWeight: i == s.stage ? FontWeight.w800 : null)),
            subtitle: () {
              final hit = s.timeline.where((t) => t.$1 == stages[i]).toList();
              return hit.isEmpty ? null : Text(hit.first.$2);
            }(),
          ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('العربية والسواق', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              if (s.truckType.isNotEmpty || s.truckBrand.isNotEmpty) Text([s.truckType, s.truckBrand].where((x) => x.isNotEmpty).join(' · ')),
              if (s.plate.isNotEmpty) Row(children: [const Text('اللوحة: '), CodeText(s.plate)]),
              if (s.trailer.isNotEmpty) Row(children: [const Text('المقطورة: '), CodeText(s.trailer)]),
              if (s.driverName.isNotEmpty) Text('السواق: ${s.driverName}'),
              if (s.driverPhone.isNotEmpty) ...[
                const SizedBox(height: 8),
                OutlinedButton.icon(onPressed: () => _call(s.driverPhone), icon: const Icon(Icons.call), label: Text('كلّم السواق ${s.driverPhone}')),
              ],
              if (s.clientOk != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('موافقتك على العربية: ${s.clientOk}')),
            ]),
          ),
        ),
        if (s.stage >= 3 || s.hasProof)
          Card(child: ListTile(leading: Icon(s.hasProof ? Icons.verified_outlined : Icons.hourglass_empty, color: s.hasProof ? DzColors.success : null), title: Text(s.hasProof ? 'إيصال الاستلام اترفع' : 'إيصال الاستلام لسه ما اترفعش'), subtitle: s.deliveryDate == null ? null : Text('التسليم ${s.deliveryDate}'))),
        if (s.breakdown.isNotEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('حساب الرحلة', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                for (final b in s.breakdown)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: Row(children: [
                      Expanded(child: Text(b.$1, style: TextStyle(fontWeight: b.$3 == 'sum' ? FontWeight.w800 : null))),
                      if (b.$2 != null) Text(b.$3 == 'num' ? _fmt(b.$2!) : '${_fmt(b.$2!)} ج.م', style: TextStyle(fontWeight: b.$3 == 'sum' ? FontWeight.w800 : null)),
                    ]),
                  ),
              ]),
            ),
          ),
        const SizedBox(height: 8),
        FilledButton.icon(onPressed: _share, icon: const Icon(Icons.share), label: const Text('انسخ رابط متابعة للمشاركة')),
        TextButton(onPressed: _stopShare, child: const Text('وقّف كل روابط المتابعة')),
      ]),
    );
  }
}

/// The client's statement: what is owed and the lines behind it.
class StatementScreen extends StatefulWidget {
  const StatementScreen({super.key});

  @override
  State<StatementScreen> createState() => _StatementScreenState();
}

class _StatementScreenState extends State<StatementScreen> {
  Future<PortalStatement>? _data;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _data ??= ServicesScope.of(context).portal.statement();
  }

  void _reload() => setState(() => _data = ServicesScope.of(context).portal.statement());

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('كشف الحساب')),
        body: FutureBuilder<PortalStatement>(
          future: _data,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) {
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text(snap.error is AuthException ? (snap.error as AuthException).messageAr : 'ما قدرناش نحمّل الكشف.', textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    OutlinedButton(onPressed: _reload, child: const Text('جرّب تاني')),
                  ]),
                ),
              );
            }
            final s = snap.data!;
            final theme = Theme.of(context);
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(padding: const EdgeInsets.all(16), children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(s.direction, style: theme.textTheme.titleMedium),
                      const SizedBox(height: 8),
                      Row(children: [const Expanded(child: Text('إجمالي الفواتير')), Text('${_fmt(s.invoiced)} ج.م')]),
                      Row(children: [const Expanded(child: Text('اللي اتدفع')), Text('${_fmt(s.paid)} ج.م')]),
                      if (s.overdue > 0) Row(children: [const Expanded(child: Text('متأخر', style: TextStyle(color: DzColors.danger))), Text('${_fmt(s.overdue)} ج.م', style: const TextStyle(color: DzColors.danger))]),
                      const Divider(height: 20),
                      Row(children: [const Expanded(child: Text('الرصيد', style: TextStyle(fontWeight: FontWeight.w800))), Text('${_fmt(s.balance)} ج.م', style: const TextStyle(fontWeight: FontWeight.w800))]),
                    ]),
                  ),
                ),
                const SizedBox(height: 12),
                if (s.lines.isEmpty) const Card(child: DzEmptyState(icon: Icons.receipt_long_outlined, title: 'مفيش حركات لسه', compact: true)),
                for (final l in s.lines)
                  Card(
                    child: ListTile(
                      title: Text([l.type, if (l.operation.isNotEmpty) l.operation].where((x) => x.isNotEmpty).join(' · ')),
                      subtitle: Text([l.date, if (l.from.isNotEmpty || l.to.isNotEmpty) '${l.from} ← ${l.to}', if (l.pending) 'تحت التسوية'].where((x) => x.isNotEmpty).join(' · ')),
                      trailing: Text(
                        l.payment != null && l.payment != 0 ? '- ${_fmt(l.payment!)}' : (l.invoice != null ? _fmt(l.invoice!) : ''),
                        style: TextStyle(fontWeight: FontWeight.w800, color: l.payment != null && l.payment != 0 ? DzColors.success : null),
                      ),
                    ),
                  ),
              ]),
            );
          },
        ),
      );
}
