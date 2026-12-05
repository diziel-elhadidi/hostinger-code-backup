import 'dart:async';

import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

void main() {
  final backend = makeBackend(area: 'supplier');
  runApp(DizielApp(
    title: 'ديزل: شريك النقل',
    surface: AppSurface.provider,
    splashFlavor: DzSplashFlavor.partner,
    repository: backend.auth,
    services: backend.services,
    home: (_) => const ServerNoticesPoller(child: ProviderHome()),
  ));
}

/// One app for driver, owner and agent. A person with several roles switches
/// with one tap at the top; every action is recorded under the active role.
class ProviderHome extends StatefulWidget {
  const ProviderHome({super.key});

  @override
  State<ProviderHome> createState() => _ProviderHomeState();
}

class _ProviderHomeState extends State<ProviderHome> {
  final _location = LocationSharer();

  @override
  void dispose() {
    _location.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = AuthScope.of(context);
    final role = auth.activeRole!;
    final status = auth.availableRoles[role]!;
    final employer = EmployerKind.forRole(role);
    return DzShell(
      key: ValueKey(role),
      title: 'ديزل',
      badge: role.labelAr,
      badgeColor: DzRoleColors.forRoleName(role.name),
      subtitle: auth.account!.name,
      actions: [
        if (auth.availableRoles.length > 1)
          PopupMenuButton<AppRole>(
            tooltip: 'تبديل الدور',
            icon: const Icon(Icons.swap_horiz),
            onSelected: auth.switchRole,
            itemBuilder: (_) => [
              for (final r in auth.availableRoles.keys)
                CheckedPopupMenuItem(value: r, checked: r == role, child: Text(r == AppRole.driver ? 'وضع القيادة' : r.labelAr)),
            ],
          ),
        const NotificationBell(),
      ],
      tabs: [
        ShellTab(
          label: 'الرئيسية',
          icon: Icons.home_outlined,
          selectedIcon: Icons.home,
          builder: (_) => _RoleHome(role: role, status: status, location: _location),
        ),
        ShellTab(
          label: role == AppRole.driver ? 'رحلتي' : 'الخريطة',
          icon: Icons.map_outlined,
          selectedIcon: Icons.map,
          builder: (_) => role == AppRole.driver ? const DriverTripTab() : const TrackingMapView(),
        ),
        ShellTab(
          label: 'فلوسي',
          icon: Icons.account_balance_wallet_outlined,
          selectedIcon: Icons.account_balance_wallet,
          builder: (_) => _MoneyTab(role: role),
        ),
      ],
      drawerEntries: [
        DrawerEntry(label: 'حسابي', icon: Icons.person_outline, onTap: (c) => pushPage(c, 'حسابي', const AccountView())),
        if (employer != null)
          DrawerEntry(
            label: 'الموظفين والصلاحيات',
            icon: Icons.groups_outlined,
            onTap: (c) => Navigator.of(c).push(MaterialPageRoute<void>(builder: (_) => employer == EmployerKind.owner ? const PortalTeamScreen() : TeamScreen(kind: employer))),
          ),
        DrawerEntry(
          label: 'المستندات المطلوبة',
          icon: Icons.description_outlined,
          onTap: (c) => pushPage(c, 'المستندات المطلوبة',
              ListView(padding: const EdgeInsets.all(16), children: [RequiredDocumentsView(role: role)])),
        ),
        DrawerEntry(
          label: 'الإشعارات',
          icon: Icons.notifications_outlined,
          onTap: (c) => Navigator.of(c).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen())),
        ),
        DrawerEntry(label: 'خروج', icon: Icons.logout, danger: true, onTap: (c) => AuthScope.of(c).logout()),
      ],
    );
  }
}

class _RoleHome extends StatelessWidget {
  const _RoleHome({required this.role, required this.status, required this.location});

  final AppRole role;
  final RoleStatus status;
  final LocationSharer location;

  @override
  Widget build(BuildContext context) {
    final pending = status != RoleStatus.active;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (pending) ...[
          Card(
            color: DzColors.amber.withValues(alpha: 0.25),
            child: ListTile(
              leading: const Icon(Icons.badge_outlined),
              title: Text('دور ${role.labelAr}: ${status.labelAr}'),
              subtitle: const Text('ارفع المستندات المطلوبة، وفريق ديزل هيراجعها ويفعّلك.'),
            ),
          ),
          const SizedBox(height: 12),
        ],
        ...switch (role) {
          AppRole.driver => [
              _DriverPanel(location: location),
            ],
          AppRole.owner => [
              if (!pending) PortalLoader(embedded: true, builder: (context, home, reload) => _OwnerPanel(home: home, reload: reload)),
              const SizedBox(height: 16),
              const VehicleTypeGallery(title: 'الأنواع اللي تقدر تسجّلها'),
            ],
          AppRole.agent => [
              if (!pending) const _AgentPanel(),
            ],
          AppRole.agentClient => [
              if (!pending) const AgentClientPanel(),
            ],
          _ => [
              const Card(
                child: ListTile(
                  leading: Icon(Icons.badge_outlined),
                  title: Text('شغلي'),
                  subtitle: Text('الطلبات والعربيات والحسابات اللي صاحب الشغل سمحلك بيها بس'),
                ),
              ),
            ],
        },
        if (pending) ...[const SizedBox(height: 16), const OnboardingDocsView(), const SizedBox(height: 16), RequiredDocumentsView(role: role)],
      ],
    );
  }
}

/// The driver's screen: current trip from diziel.app, the next-stage button,
/// location sharing (sent every 20 s while sharing) and delivery proof.
/// Nothing here blocks the driver; the server and ops handle exceptions.
class _DriverPanel extends StatefulWidget {
  const _DriverPanel({required this.location});

  final LocationSharer location;

  @override
  State<_DriverPanel> createState() => _DriverPanelState();
}

String _hm(DateTime d) => '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';

class _DriverPanelState extends State<_DriverPanel> {
  Future<DriverHome>? _home;
  final _buffer = <TrackPoint>[];
  Timer? _flush;
  bool _busy = false;

  DriverService get _driver => ServicesScope.of(context).driver;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _home ??= _driver.home();
  }

  @override
  void dispose() {
    _flush?.cancel();
    super.dispose();
  }

  Future<void> _reload() async {
    final next = _driver.home();
    setState(() => _home = next);
    try {
      await next;
    } catch (_) {}
  }

  Future<void> _send() async {
    if (_buffer.isEmpty) return;
    final batch = List.of(_buffer);
    _buffer.clear();
    try {
      await _driver.sendPoints(batch);
    } catch (_) {
      // No signal: keep the newest points and try again next round.
      _buffer.insertAll(0, batch.skip(batch.length > 40 ? batch.length - 40 : 0));
    }
  }

  Future<void> _toggle(Duration every) async {
    final messenger = ScaffoldMessenger.of(context);
    if (widget.location.isSharing) {
      await widget.location.stop();
      _flush?.cancel();
      await _send();
      messenger.showSnackBar(const SnackBar(content: Text('وقفت. موقعك مش بيتشارك دلوقتي')));
      return;
    }
    final result = await widget.location.start(context, onPosition: (p) {
      _buffer.add(TrackPoint(lat: p.latitude, lng: p.longitude, accuracy: p.accuracy, speedMps: p.speed, at: p.timestamp));
    });
    if (result == SharingResult.started) {
      _flush?.cancel();
      _flush = Timer.periodic(every, (_) => _send());
    }
    messenger.showSnackBar(SnackBar(content: Text(sharingResultMessage(result))));
  }

  Future<void> _advance(DriverTrip trip) async {
    final to = trip.next!;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(driverStageAction(to)),
        content: Text('هنبلّغ الشركة والعميل إن الرحلة بقت "$to".'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('لأ')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('أيوه، أكّد')),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await _driver.advance(to);
      await _send();
      await _reload();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
      await _reload();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _proof(DriverTrip? trip) async {
    final messenger = ScaffoldMessenger.of(context);
    if (trip == null || !trip.canPod) {
      messenger.showSnackBar(const SnackBar(content: Text('صوّر إيصال الاستلام الموقّع بعد ما تأكد التسليم')));
      return;
    }
    final shot = await ImagePicker().pickImage(source: ImageSource.camera, imageQuality: 70, maxWidth: 1800);
    if (shot == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final count = await _driver.uploadPod(trip.code, shot.name, await shot.readAsBytes());
      messenger.showSnackBar(SnackBar(content: Text('اترفعت الصورة ($count). شكراً!')));
      await _reload();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sos(DriverHome? home) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const ListTile(title: Text('طوارئ', style: TextStyle(fontWeight: FontWeight.w800, color: DzColors.danger))),
          for (final s in ['عطل في العربية', 'حادث', 'تهديد أو سرقة', 'اتصال بالتشغيل'])
            ListTile(leading: const Icon(Icons.warning_amber_rounded, color: DzColors.danger), title: Text(s), onTap: () => Navigator.pop(context, s)),
          if ((home?.whatsapp ?? '').isNotEmpty)
            ListTile(leading: const Icon(Icons.phone), title: const Text('رقم طوارئ الشركة'), subtitle: CodeText(home!.whatsapp)),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    final last = _buffer.isEmpty ? null : _buffer.last;
    String title;
    String body;
    try {
      final r = await _driver.sos(choice, lat: last?.lat, lng: last?.lng);
      final phone = r.phone.isNotEmpty ? r.phone : (home?.whatsapp ?? '');
      title = 'البلاغ وصل للتشغيل';
      body = 'كود البلاغ ${r.code}.${last == null ? ' الموقع ما اتبعتش، شغّل "جاهز للشغل".' : ' موقعك اتبعت.'}${phone.isEmpty ? '' : '\nلو الموضوع عاجل كلّمهم على: $phone'}';
    } on AuthException catch (e) {
      title = 'البلاغ ما وصلش';
      body = '${e.messageAr}\nكلّم الشركة بالتليفون دلوقتي${(home?.whatsapp ?? '').isEmpty ? '.' : ' على: ${home!.whatsapp}'}';
    } catch (_) {
      title = 'البلاغ ما وصلش';
      body = 'مفيش نت. كلّم الشركة بالتليفون دلوقتي${(home?.whatsapp ?? '').isEmpty ? '.' : ' على: ${home!.whatsapp}'}';
    }
    await _send();
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [FilledButton(onPressed: () => Navigator.pop(context), child: const Text('تمام'))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<DriverHome>(
        future: _home,
        builder: (context, snap) {
          final home = snap.data;
          final trip = home?.current;
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            ListenableBuilder(
              listenable: widget.location,
              builder: (context, _) => QuickActionsRow(actions: [
                QuickAction(
                  label: widget.location.isSharing ? 'جاهز · وقّف' : 'جاهز للشغل',
                  icon: widget.location.isSharing ? Icons.wifi_tethering : Icons.power_settings_new,
                  color: widget.location.isSharing ? DzColors.success : DzColors.ink,
                  onTap: () => _toggle(home?.every ?? const Duration(seconds: 20)),
                ),
                QuickAction(label: 'تصوير إثبات', icon: Icons.photo_camera_outlined, onTap: () => _proof(trip)),
                QuickAction(label: 'طوارئ SOS', icon: Icons.sos, color: DzColors.danger, onTap: () => _sos(home)),
                QuickAction(label: 'المستندات', icon: Icons.folder_copy_outlined, onTap: () => pushPage(context, 'المستندات', const DocsScreen(driver: true))),
                QuickAction(label: 'فلوسي', icon: Icons.account_balance_wallet_outlined, onTap: () => pushPage(context, 'فلوسي', const DriverMoneyScreen())),
              ]),
            ),
            if (home != null && home.isStale) ...[
              const SizedBox(height: 12),
              Card(
                color: DzColors.amber.withValues(alpha: 0.25),
                child: ListTile(
                  leading: const Icon(Icons.cloud_off),
                  title: const Text('مفيش نت. ده آخر شكل محفوظ للرحلة'),
                  subtitle: Text('اتحفظ ${_hm(home.savedAt!)}. تحديث المرحلة وإرسال الموقع محتاجين نت.'),
                  trailing: IconButton(icon: const Icon(Icons.refresh), onPressed: _reload),
                ),
              ),
            ],
            if (home != null && home.compliance.isNotEmpty) ...[
              const SizedBox(height: 12),
              Card(
                child: Column(children: [
                  for (final c in home.compliance)
                    ListTile(
                      leading: Icon(c.expired ? Icons.error_outline : Icons.schedule, color: c.expired ? DzColors.danger : DzColors.warning),
                      title: Text(c.expired ? '${c.what} منتهي من ${-c.days} يوم' : '${c.what} بينتهي بعد ${c.days} يوم'),
                      subtitle: Text('تاريخ الانتهاء ${c.exp}. كلّم الشركة تجدّده. ده تنبيه بس ومش بيوقف شغلك.'),
                    ),
                ]),
              ),
            ],
            const SizedBox(height: 16),
            StatsCard(
              title: 'شغلك',
              trailing: home?.company ?? '',
              stats: [('${home?.total ?? '-'}', 'رحلة'), ('${home?.month ?? '-'}', 'سلّمتها الشهر ده')],
            ),
            const SizedBox(height: 16),
            if (snap.connectionState == ConnectionState.waiting)
              const Card(child: Padding(padding: EdgeInsets.all(24), child: LinearProgressIndicator()))
            else if (snap.hasError)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.cloud_off),
                  title: const Text('مش قادرين نوصل للسيرفر'),
                  subtitle: Text(snap.error is AuthException ? (snap.error as AuthException).messageAr : 'اتأكد من النت'),
                  trailing: TextButton(onPressed: _reload, child: const Text('جرّب تاني')),
                ),
              )
            else if (trip == null)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.hourglass_empty),
                  title: const Text('مفيش رحلة دلوقتي'),
                  subtitle: const Text('أول ما الشركة توافق على رحلة ليك هتظهر هنا وهيوصلك إشعار.'),
                  trailing: IconButton(icon: const Icon(Icons.refresh), onPressed: _reload),
                ),
              )
            else
              _TripCard(trip: trip, busy: _busy, onAdvance: () => _advance(trip), onProof: () => _proof(trip), onRefresh: _reload),
          ]);
        },
      );
}

class _TripCard extends StatelessWidget {
  const _TripCard({required this.trip, required this.busy, required this.onAdvance, required this.onProof, required this.onRefresh});

  final DriverTrip trip;
  final bool busy;
  final VoidCallback onAdvance;
  final VoidCallback onProof;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    final done = trip.next == null;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(children: [
              CodeText(trip.code),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: done ? DzColors.success : DzColors.blue, borderRadius: BorderRadius.circular(20)),
                child: Text(trip.status, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
              ),
              IconButton(icon: const Icon(Icons.refresh), onPressed: onRefresh),
            ]),
            const SizedBox(height: 10),
            Text(trip.routeAr, style: Theme.of(context).textTheme.titleMedium),
            Text([
              if (trip.cargo.isNotEmpty) trip.cargo,
              if (trip.tons != null) '${trip.tons} طن',
              if (trip.plate.isNotEmpty) trip.plate,
            ].join(' · ')),
            const SizedBox(height: 10),
            TweenAnimationBuilder<double>(
              tween: Tween(end: trip.progress),
              duration: const Duration(milliseconds: 400),
              builder: (_, v, __) => LinearProgressIndicator(value: v, minHeight: 8, color: DzColors.success, backgroundColor: DzColors.border),
            ),
            const SizedBox(height: 6),
            Wrap(spacing: 6, children: [
              for (var i = 0; i < driverStages.length; i++)
                Text(driverStages[i], style: TextStyle(color: i <= trip.stage ? DzColors.ink : DzColors.muted, fontWeight: i == trip.stage ? FontWeight.w800 : null)),
            ]),
            if (trip.custody > 0 || trip.tipTotal > 0) ...[
              const SizedBox(height: 10),
              Text([
                if (trip.custody > 0) 'عهدة ${trip.custody.toStringAsFixed(trip.custody % 1 == 0 ? 0 : 2)} ج.م',
                if (trip.tipTotal > 0) 'إكرامية ${trip.tipTotal.toStringAsFixed(trip.tipTotal % 1 == 0 ? 0 : 2)} ج.م',
              ].join(' · ')),
            ],
            if (trip.waitingClient) ...[
              const SizedBox(height: 10),
              const Text('مستنيين العميل يوافق على العربية. استنى تعليمات الشركة.', style: TextStyle(color: DzColors.danger)),
            ],
            const SizedBox(height: 12),
            OutlinedButton.icon(onPressed: () => showTripDocUpload(context, trip.code), icon: const Icon(Icons.add_a_photo_outlined), label: const Text('ارفع إيصال أو صورة للرحلة')),
            const SizedBox(height: 8),
            if (!done)
              FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(58)),
                onPressed: busy || trip.waitingClient ? null : onAdvance,
                child: Text(driverStageAction(trip.next!)),
              )
            else if (trip.canPod)
              FilledButton.icon(
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(58)),
                onPressed: busy ? null : onProof,
                icon: const Icon(Icons.photo_camera),
                label: Text(trip.pod == 0 ? 'صوّر إيصال الاستلام' : 'صورة تانية (اترفع ${trip.pod})'),
              ),
          ],
        ),
      ),
    );
  }
}

/// Owner's day: price requests to answer, fleet, and trips, all from diziel.app.
class _OwnerPanel extends StatelessWidget {
  const _OwnerPanel({required this.home, required this.reload});

  final PortalHome home;
  final Future<void> Function() reload;

  @override
  Widget build(BuildContext context) {
    final open = home.openQuotes.where((q) => q.price == null).length;
    final approved = home.trucks.where((t) => t.approval == 'معتمد').length;
    final active = home.shipments.where((s) => s.stage >= 0 && s.stage < 3).length;
    Future<void> openPage(String title, Widget Function(PortalHome h, Future<void> Function() r) page) async {
      await pushPage(context, title, PortalLoader(builder: (context, h, r) => page(h, r)));
      await reload();
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      QuickActionsRow(actions: [
        QuickAction(label: open > 0 ? 'طلبات أسعار ($open)' : 'طلبات الأسعار', icon: Icons.request_quote_outlined, color: open > 0 ? DzColors.blue : DzColors.ink, onTap: () => openPage('طلبات الأسعار', (h, r) => SupplierQuotesScreen(home: h, reload: r))),
        QuickAction(label: 'عربياتي وسواقيني', icon: Icons.local_shipping_outlined, onTap: () => openPage('عربياتي وسواقيني', (h, r) => FleetScreen(home: h, reload: r))),
        QuickAction(label: 'المستندات', icon: Icons.folder_copy_outlined, onTap: () => pushPage(context, 'المستندات', const DocsScreen())),
        QuickAction(label: 'وكلائي', icon: Icons.handshake_outlined, onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AgentHubScreen(asAgent: false)))),
      ]),
      const SizedBox(height: 16),
      StatsCard(title: 'أسطولك', trailing: '${home.shipments.length} رحلة', stats: [('${home.trucks.length}', 'عربية'), ('$approved', 'معتمدة'), ('$active', 'رحلة شغالة')]),
      const SizedBox(height: 16),
      for (final s in home.shipments.take(5))
        Card(child: ListTile(leading: const Icon(Icons.route_outlined), title: Text(s.routeAr), subtitle: Text([s.status, s.plate, if (s.driverName.isNotEmpty) s.driverName].where((x) => x.isNotEmpty).join(' · ')))),
      if (home.shipments.isEmpty) const Card(child: ListTile(leading: Icon(Icons.inbox_outlined), title: Text('مفيش رحلات لسه'), subtitle: Text('رد على طلبات الأسعار عشان تاخد شغل.'))),
    ]);
  }
}


class _MoneyTab extends StatelessWidget {
  const _MoneyTab({required this.role});

  final AppRole role;

  @override
  Widget build(BuildContext context) {
    if (role == AppRole.driver) {
      return const ComingNext(
        icon: Icons.lock_outline,
        title: 'أجرك',
        message: 'هتشوف هنا أجر كل رحلة والمصروفات والعهدة. حسابات الرحلة الكاملة بتظهر بس لو صاحب العربية اداك صلاحية المدفوعات.',
      );
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: const [
        StatsCard(title: 'مستحقاتك (تجريبي)', stats: [('49,300', 'ج.م مستحق'), ('28,400', 'ج.م اتصرف'), ('20,900', 'ج.م متبقي')]),
        SizedBox(height: 16),
        Card(
          child: ListTile(
            leading: Icon(Icons.account_balance_outlined),
            title: Text('حساب استلام فلوسك'),
            subtitle: Text('إنستاباي أو حساب بنكي أو محفظة. تغييره بيحتاج تأكيد منك بس.'),
          ),
        ),
      ],
    );
  }
}

/// The agent's day: his relationships and what he has brought in, all from diziel.app.
class _AgentPanel extends StatefulWidget {
  const _AgentPanel();

  @override
  State<_AgentPanel> createState() => _AgentPanelState();
}

class _AgentPanelState extends State<_AgentPanel> {
  Future<AgentHome>? _home;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _home ??= ServicesScope.of(context).agent.home();
  }

  void _reload() => setState(() => _home = ServicesScope.of(context).agent.home());

  String _egp(double v) => '${v == v.roundToDouble() ? v.toInt() : v.toStringAsFixed(2)} ج.م';

  @override
  Widget build(BuildContext context) => FutureBuilder<AgentHome>(
        future: _home,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) {
            return const Card(child: Padding(padding: EdgeInsets.all(24), child: LinearProgressIndicator()));
          }
          if (snap.hasError) {
            return Card(
              child: ListTile(
                leading: const Icon(Icons.cloud_off),
                title: const Text('مش قادرين نوصل للسيرفر'),
                subtitle: Text(snap.error is AuthException ? (snap.error as AuthException).messageAr : 'اتأكد من النت'),
                trailing: TextButton(onPressed: _reload, child: const Text('جرّب تاني')),
              ),
            );
          }
          final h = snap.data!;
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            QuickActionsRow(actions: [
              QuickAction(label: 'ملّاكي', icon: Icons.handshake_outlined, onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AgentHubScreen(asAgent: true)))),
              QuickAction(label: 'أسطولي', icon: Icons.local_shipping_outlined, onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AgentFleetScreen()))),
            ]),
            const SizedBox(height: 16),
            StatsCard(title: 'مكتبك', trailing: h.name, stats: [('${h.recruits}', 'مسجّل عن طريقك'), ('${h.activated}', 'اشتغلوا'), ('${h.trips}', 'رحلة')]),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('حسابك', style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 8),
                  Row(children: [const Expanded(child: Text('المستحق')), Text(_egp(h.earned), style: const TextStyle(fontWeight: FontWeight.w700))]),
                  Row(children: [const Expanded(child: Text('اللي اتسلّم')), Text(_egp(h.paid), style: const TextStyle(fontWeight: FontWeight.w700))]),
                  const Divider(height: 20),
                  Row(children: [const Expanded(child: Text('الباقي ليك')), Text(_egp(h.balance), style: const TextStyle(fontWeight: FontWeight.w800))]),
                ]),
              ),
            ),
          ]);
        },
      );
}
