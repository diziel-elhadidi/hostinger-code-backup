import 'package:flutter/material.dart';

import '../app/services.dart';
import '../auth/auth_controller.dart';
import '../orders/create_order_screen.dart';
import '../orders/order.dart';
import '../portal/portal_screens.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';
import '../widgets/shell.dart';
import '../tracking/tracking_map_screen.dart';

/// The agent acting as a client of his own: he orders transport on his client party with the same login.
/// It uses the client's routes (`portal/*`), so offers, truck approvals and tracking work as for any client.
class AgentClientPanel extends StatefulWidget {
  const AgentClientPanel({super.key});

  @override
  State<AgentClientPanel> createState() => _AgentClientPanelState();
}

class _AgentClientPanelState extends State<AgentClientPanel> {
  Future<List<OrderSummary>>? _orders;

  void _load() {
    _orders = ServicesScope.of(context).orders.myOrders(AuthScope.of(context).account!.id);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_orders == null) _load();
  }

  Future<void> _newOrder() async {
    final order = await Navigator.of(context).push<OrderSummary>(MaterialPageRoute(builder: (_) => const CreateOrderScreen()));
    if (order != null && mounted) setState(_load);
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        QuickActionsRow(actions: [
          QuickAction(label: 'طلب نقل جديد', icon: Icons.add_box_outlined, onTap: _newOrder, color: DzColors.blue),
          QuickAction(label: 'تتبع حي', icon: Icons.location_on_outlined, onTap: () => pushPage(context, 'التتبع', const TrackingMapView())),
        ]),
        PortalLoader(
          embedded: true,
          builder: (context, home, reload) => Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [ClientDecisionsCard(home: home, reload: reload), const SizedBox(height: 12), ClientServiceCard(home: home, reload: reload)]),
          ),
        ),
        const SizedBox(height: 16),
        Text('طلباتي كعميل', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        FutureBuilder<List<OrderSummary>>(
          future: _orders,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Card(child: Padding(padding: EdgeInsets.all(24), child: LinearProgressIndicator()));
            if (snap.hasError) {
              return Card(
                child: ListTile(
                  leading: const Icon(Icons.cloud_off),
                  title: const Text('مش قادرين نحمّل طلباتك'),
                  trailing: TextButton(onPressed: () => setState(_load), child: const Text('جرّب تاني')),
                ),
              );
            }
            final orders = snap.data!;
            if (orders.isEmpty) return const Card(child: ListTile(title: Text('لسه ما طلبتش نقل لنفسك'), subtitle: Text('دوس "طلب نقل جديد". الطلب بيعدّي على موافقة الإدارة زي أي عميل.')));
            return Column(children: [
              for (final o in orders)
                Card(
                  child: ListTile(
                    title: Text(o.routeAr),
                    subtitle: Text([o.statusLabel, if (o.draft.cargo.isNotEmpty) o.draft.cargo, if (o.draft.tons > 0) '${o.draft.tons} طن', '${o.draft.trucks} عربية'].join(' · ')),
                    trailing: CodeText(o.code),
                  ),
                ),
            ]);
          },
        ),
      ]);
}
