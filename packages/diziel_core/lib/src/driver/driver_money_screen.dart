import '../api/api_client.dart';
import 'package:flutter/material.dart';

import '../app/services.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';
import 'driver_service.dart';

String _egp(double v) => '${v == v.roundToDouble() ? v.toInt() : v.toStringAsFixed(2)} ج.م';

/// "فلوسي": the driver's custody and tips per trip. Never shows trip prices.
/// Custody is part of the truck's account, so it is shown apart from the tips.
class DriverMoneyScreen extends StatefulWidget {
  const DriverMoneyScreen({super.key});

  @override
  State<DriverMoneyScreen> createState() => _DriverMoneyScreenState();
}

class _DriverMoneyScreenState extends State<DriverMoneyScreen> {
  Future<DriverMoney>? _future;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _future ??= ServicesScope.of(context).driver.money();
  }

  Future<void> _reload() async {
    final next = ServicesScope.of(context).driver.money();
    setState(() => _future = next);
    await next.catchError((_) => DriverMoney(const {}));
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<DriverMoney>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(snap.error is ApiException ? (snap.error as ApiException).messageAr : 'ما قدرناش نجيب فلوسك. اتأكد من النت وجرّب تاني.', textAlign: TextAlign.center),
                  const SizedBox(height: 12),
                  OutlinedButton(onPressed: _reload, child: const Text('جرّب تاني')),
                ]),
              ),
            );
          }
          final m = snap.data!;
          final theme = Theme.of(context);
          return RefreshIndicator(
            onRefresh: _reload,
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Row(children: [
                  Expanded(child: _Total(label: 'العهدة', value: _egp(m.custody), hint: 'من حساب العربية')),
                  const SizedBox(width: 12),
                  Expanded(child: _Total(label: 'الإكراميات', value: _egp(m.tipTotal), hint: 'ليك')),
                ]),
                if (m.note.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Text(m.note, style: theme.textTheme.bodySmall?.copyWith(color: DzColors.muted)),
                ],
                const SizedBox(height: 16),
                if (m.trips.isEmpty)
                  const Card(child: DzEmptyState(icon: Icons.account_balance_wallet_outlined, title: 'مفيش عهدة أو إكراميات مسجّلة لحد دلوقتي.', compact: true))
                else
                  for (final t in m.trips)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            Directionality(textDirection: TextDirection.ltr, child: Text(t.code, style: const TextStyle(fontWeight: FontWeight.w800))),
                            const Spacer(),
                            Text(t.date, style: theme.textTheme.bodySmall),
                          ]),
                          const SizedBox(height: 4),
                          Text('${t.route} · ${t.status}', style: theme.textTheme.bodyMedium),
                          const Divider(height: 24),
                          if (t.custody > 0) _Line('عهدة (حساب العربية)', _egp(t.custody)),
                          if (t.tipClient > 0) _Line('إكرامية من العميل', _egp(t.tipClient)),
                          if (t.tipCompany > 0) _Line('إكرامية من ديزل', _egp(t.tipCompany)),
                        ]),
                      ),
                    ),
              ],
            ),
          );
        },
      );
}

class _Total extends StatelessWidget {
  const _Total({required this.label, required this.value, required this.hint});

  final String label;
  final String value;
  final String hint;

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            Text(value, style: Theme.of(context).textTheme.headlineSmall),
            Text(hint, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: DzColors.muted)),
          ]),
        ),
      );
}

class _Line extends StatelessWidget {
  const _Line(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(children: [Expanded(child: Text(label)), Text(value, style: const TextStyle(fontWeight: FontWeight.w700))]),
      );
}
