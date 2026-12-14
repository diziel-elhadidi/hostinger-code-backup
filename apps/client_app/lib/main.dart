import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';

void main() {
  final backend = makeBackend();
  runApp(DizielApp(
    title: 'ديزل: اطلب نقل',
    surface: AppSurface.client,
    // العميل بيدخل بكود الإيميل أو جوجل، مش بكلمة سر.
    emailCodeLogin: true,
    repository: backend.auth,
    services: backend.services,
    home: (_) => const ServerNoticesPoller(child: ClientHome()),
  ));
}

/// Shared list of the client's orders, reloaded after a new order.
class _OrdersModel extends ChangeNotifier {
  List<OrderSummary> orders = const [];
  bool loaded = false;

  Future<void> load(OrderRepository repo, String clientId) async {
    loaded = true;
    orders = await repo.myOrders(clientId);
    notifyListeners();
  }
}

class ClientHome extends StatefulWidget {
  const ClientHome({super.key});

  @override
  State<ClientHome> createState() => _ClientHomeState();
}

class _ClientHomeState extends State<ClientHome> {
  final _orders = _OrdersModel();

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_orders.loaded) _reload();
  }

  Future<void> _reload() => _orders.load(ServicesScope.of(context).orders, AuthScope.of(context).account!.id);

  Future<void> _newOrder(BuildContext context) async {
    final auth = AuthScope.of(context);
    if (auth.availableRoles[auth.activeRole] != RoleStatus.active) {
      showError(context, 'طلب النقل بيتفعل بعد اعتماد حسابك');
      return;
    }
    final notifications = NotificationsScope.of(context);
    final order = await Navigator.of(context).push<OrderSummary>(
      MaterialPageRoute(builder: (_) => const CreateOrderScreen()),
    );
    if (order == null) return;
    notifications.add(AppNotification(
      title: 'اتبعت طلبك ${order.code}',
      body: '${order.routeAr} · تحت مراجعة فريق التشغيل',
      kind: NotificationKind.order,
    ));
    await _reload();
  }

  @override
  Widget build(BuildContext context) {
    final account = AuthScope.of(context).account!;
    return DzShell(
      title: 'ديزل',
      badge: 'العميل',
      subtitle: account.name,
      actions: const [NotificationBell()],
      tabs: [
        ShellTab(
          label: 'الرئيسية',
          icon: Icons.home_outlined,
          selectedIcon: Icons.home,
          builder: (_) => ListenableBuilder(
            listenable: _orders,
            builder: (context, _) => _HomeTab(orders: _orders.orders, onNewOrder: () => _newOrder(context)),
          ),
        ),
        ShellTab(
          label: 'طلباتي',
          icon: Icons.receipt_long_outlined,
          selectedIcon: Icons.receipt_long,
          builder: (_) => ListenableBuilder(
            listenable: _orders,
            builder: (context, _) => _OrdersTab(orders: _orders.orders, onRefresh: _reload),
          ),
        ),
        ShellTab(
          label: 'التتبع',
          icon: Icons.map_outlined,
          selectedIcon: Icons.map,
          builder: (_) => const TrackingMapView(),
        ),
      ],
      drawerEntries: [
        DrawerEntry(label: 'حسابي', icon: Icons.person_outline, onTap: (c) => pushPage(c, 'حسابي', const AccountView())),
        DrawerEntry(
          label: 'الموظفين والصلاحيات',
          icon: Icons.groups_outlined,
          onTap: (c) => Navigator.of(c).push(MaterialPageRoute<void>(builder: (_) => const PortalTeamScreen())),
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

class _HomeTab extends StatelessWidget {
  const _HomeTab({required this.orders, required this.onNewOrder});

  final List<OrderSummary> orders;
  final VoidCallback onNewOrder;

  @override
  Widget build(BuildContext context) {
    final auth = AuthScope.of(context);
    final approved = auth.availableRoles[auth.activeRole] == RoleStatus.active;
    final tons = orders.fold<double>(0, (s, o) => s + o.draft.tons * o.draft.trucks);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (!approved) ...[
          Card(
            color: DzColors.amber.withValues(alpha: 0.25),
            child: const ListTile(
              leading: Icon(Icons.hourglass_top),
              title: Text('حسابك قيد المراجعة'),
              subtitle: Text('تقدر تتفرج على التطبيق دلوقتي. طلب النقل هيتفعل أول ما فريق ديزل يعتمد حسابك.'),
            ),
          ),
          const SizedBox(height: 12),
        ],
        QuickActionsRow(actions: [
          QuickAction(label: 'طلب جديد', icon: Icons.add_box_outlined, onTap: onNewOrder, color: DzColors.blue),
          QuickAction(label: 'تتبع حي', icon: Icons.location_on_outlined, onTap: () => pushPage(context, 'التتبع', const TrackingMapView())),
          QuickAction(label: 'المستندات', icon: Icons.folder_copy_outlined, onTap: () => pushPage(context, 'المستندات', const DocsScreen())),
          QuickAction(label: 'كشف الحساب', icon: Icons.receipt_long_outlined, onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const StatementScreen()))),
          QuickAction(
            label: 'الإشعارات',
            icon: Icons.notifications_outlined,
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen())),
          ),
        ]),
        if (approved) PortalLoader(embedded: true, builder: (context, home, reload) => Padding(padding: const EdgeInsets.only(top: 16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [ClientDecisionsCard(home: home, reload: reload), const SizedBox(height: 12), ClientShipmentsCard(home: home), const SizedBox(height: 12), ClientServiceCard(home: home, reload: reload)]))),
        const SizedBox(height: 16),
        StatsCard(
          title: 'شحناتك',
          trailing: '${orders.length} طلب',
          stats: [
            ('${orders.length}', 'طلبات'),
            ('${orders.where((o) => o.status == OrderStatus.underReview).length}', 'تحت المراجعة'),
            (tons == tons.roundToDouble() ? tons.toStringAsFixed(0) : tons.toStringAsFixed(1), 'طن'),
          ],
        ),
        const SizedBox(height: 20),
        const VehicleTypeGallery(title: 'اختار العربية المناسبة لشحنتك'),
        if (!approved) ...[
          const SizedBox(height: 24),
          const OnboardingDocsView(),
          const SizedBox(height: 16),
          const RequiredDocumentsView(role: AppRole.client),
        ],
      ],
    );
  }
}

class _OrdersTab extends StatefulWidget {
  const _OrdersTab({required this.orders, required this.onRefresh});

  final List<OrderSummary> orders;
  final Future<void> Function() onRefresh;

  @override
  State<_OrdersTab> createState() => _OrdersTabState();
}

class _OrdersTabState extends State<_OrdersTab> {
  final _query = ListQuery<OrderSummary>();

  Future<void> _open(OrderSummary o) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      final home = await ServicesScope.of(context).portal.home();
      final r = home.requests.where((x) => x.code == o.code).firstOrNull;
      if (!mounted) return;
      if (r != null && (r.offers.isNotEmpty || r.waiting > 0)) {
        // pushPage بيفتح الصفحة جوه Scaffold (بالعنوان وزرار الرجوع). الشاشة
        // نفسها بترجّع ListView، فمن غير الغلاف ده بتفتح من غير AppBar ولا
        // Material — وCard/Chip محتاجين Material.
        await pushPage(context, 'اختار العرض', RequestOffersScreen(request: r, canChoose: home.can('offers')));
        await widget.onRefresh();
        return;
      }
      messenger.showSnackBar(SnackBar(content: Text(r == null ? 'الطلب مش ظاهر في حسابك دلوقتي.' : 'لسه مفيش عروض على الطلب ده. الحالة: ${r.state}')));
    } on AuthException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.messageAr)));
    }
  }

  /// Statuses come from diziel.app wording, so the chips follow the data.
  static List<FilterGroup<OrderSummary>> _groupsFor(List<OrderSummary> all) => [
        FilterGroup('الحالة', [
          for (final s in {for (final o in all) o.statusLabel}) FilterOption(s, (o) => o.statusLabel == s),
        ]),
        FilterGroup('البضاعة', [
          for (final c in {for (final o in all) if (o.draft.cargo.isNotEmpty) o.draft.cargo}) FilterOption(c, (o) => o.draft.cargo == c),
        ]),
      ];

  static final _sorts = <SortOption<OrderSummary>>[
    SortOption('الأحدث', (a, b) => b.createdAt.compareTo(a.createdAt)),
    SortOption('الأعلى سعراً', (a, b) => (b.priceEgp ?? b.draft.initialPriceEgp).compareTo(a.priceEgp ?? a.draft.initialPriceEgp)),
  ];

  @override
  Widget build(BuildContext context) {
    final all = widget.orders;
    if (all.isEmpty) {
      return const ComingNext(
        icon: Icons.receipt_long,
        title: 'لسه ما عندكش طلبات',
        message: 'دوس "طلب جديد" من الرئيسية. هتوافق على كل عربية قبل ما تتحرك.',
      );
    }
    final groups = _groupsFor(all);
    final shown = _query.apply(
      all,
      searchFields: (o) => [o.code, o.draft.pickup, o.draft.dropoff, o.statusLabel, o.draft.cargo, ...o.draft.parcels.map((p) => p.description)],
      groups: groups,
      sorts: _sorts,
    );
    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: shown.length + 1,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (context, i) {
          if (i == 0) {
            return SearchFilterBar<OrderSummary>(
              query: _query,
              onChanged: () => setState(() {}),
              hint: 'دوّر بالكود أو المكان أو البضاعة',
              total: all.length,
              shown: shown.length,
              groups: groups,
              sorts: _sorts,
            );
          }
          final o = shown[i - 1];
          return Card(
            child: InkWell(
              onTap: () => _open(o),
              child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(children: [
                    Expanded(child: Text(o.routeAr, style: Theme.of(context).textTheme.titleMedium)),
                    CodeText(o.code),
                  ]),
                  const SizedBox(height: 6),
                  Text([
                    if (o.draft.cargo.isNotEmpty) o.draft.cargo,
                    if (o.draft.tons > 0) '${o.draft.tons} طن',
                    '${o.draft.trucks} عربية',
                  ].join(' · ')),
                  if (o.draft.returnLeg != null) const Text('فيه راجعة مدمجة', style: TextStyle(color: DzColors.success)),
                  const SizedBox(height: 8),
                  Row(children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(color: DzColors.blue.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(20)),
                      child: Text(o.statusLabel, style: const TextStyle(color: DzColors.blue, fontWeight: FontWeight.w700)),
                    ),
                    const Spacer(),
                    // One message per card: never "awaiting pricing" next to a "quote sent" status.
                    Text(
                        (o.priceEgp ?? o.draft.initialPriceEgp) > 0
                            ? '${o.priceEgp ?? o.draft.initialPriceEgp} ج.م'
                            : o.statusLabel.contains('عرض')
                                ? 'دوس تشوف العروض'
                                : 'السعر بعد المراجعة',
                        style: const TextStyle(fontWeight: FontWeight.w800)),
                  ]),
                ],
              ),
            ),
            ),
          );
        },
      ),
    );
  }
}

