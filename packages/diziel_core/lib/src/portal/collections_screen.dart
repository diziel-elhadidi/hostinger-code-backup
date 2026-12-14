import 'package:flutter/material.dart';

import '../api/portal_service.dart';
import '../app/services.dart';
import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import 'transfer_screen.dart';

String _money(double v) => '${v == v.roundToDouble() ? v.toInt() : v.toStringAsFixed(2)}';

/// التحصيلات: تذاكر العميل المستحقة ومواعيدها، ومنها على شاشة السداد.
///
/// الميعاد بييجي محسوب من السيرفر (تاريخ التسليم + أيام السماح) أو مكتوب
/// بإيد الحسابات. التطبيق مابيحسبش ميعاد من نفسه.
class CollectionsScreen extends StatefulWidget {
  const CollectionsScreen({super.key});

  @override
  State<CollectionsScreen> createState() => _CollectionsScreenState();
}

class _CollectionsScreenState extends State<CollectionsScreen> {
  Future<PortalCollections>? _data;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _data ??= ServicesScope.of(context).portal.collections();
  }

  void _reload() => setState(() => _data = ServicesScope.of(context).portal.collections());

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('التحصيلات')),
        body: FutureBuilder<PortalCollections>(
          future: _data,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) {
              final e = snap.error;
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text(e is AuthException ? e.messageAr : 'ما قدرناش نحمّل التحصيلات.', textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    OutlinedButton(onPressed: _reload, child: const Text('جرّب تاني')),
                  ]),
                ),
              );
            }
            final c = snap.data!;
            if (c.rows.isEmpty) {
              return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('مفيش مستحقات عليك دلوقتي.')));
            }
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(padding: const EdgeInsets.all(16), children: [
                Text('الإجمالي المستحق ${_money(c.total)} ج.م',
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
                const SizedBox(height: 12),
                for (final r in c.rows) _ticket(context, r),
              ]),
            );
          },
        ),
      );

  Widget _ticket(BuildContext context, PortalCollection r) {
    final due = r.due;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text(r.opCode.isEmpty ? r.bolNo : r.opCode, style: const TextStyle(fontWeight: FontWeight.w800))),
            if (r.late)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(color: DzColors.danger, borderRadius: BorderRadius.circular(20)),
                child: const Text('متأخر', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12)),
              ),
          ]),
          const SizedBox(height: 6),
          Text('${_money(due > 0 ? due : r.amount)} ج.م', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(r.dueLabel, style: const TextStyle(color: DzColors.muted, height: 1.5)),
          if (r.bolNo.isNotEmpty) Text('بوليصة ${r.bolNo}', style: const TextStyle(color: DzColors.muted, fontSize: 12)),
          const SizedBox(height: 10),
          if (r.opCode.isNotEmpty)
            FilledButton.icon(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(
                builder: (_) => TransferScreen(operation: r.opCode),
              )),
              icon: const Icon(Icons.account_balance_outlined),
              label: const Text('ادفع'),
            ),
        ]),
      ),
    );
  }
}
