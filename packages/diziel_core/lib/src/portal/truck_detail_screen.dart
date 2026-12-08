import 'package:flutter/material.dart';

import '../api/agent_service.dart';
import '../api/portal_service.dart';
import '../app/services.dart';
import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../validation/egypt.dart';
import '../widgets/common.dart';
import '../widgets/shell.dart';

/// صفحة العربية الواحدة للمالك (والوكيل): الدخل من النقلات، المصاريف بالبند،
/// الصيانة والدفعات، السواقين اللي ساقوها، والربح — كله من أرقام السيرفر.
///
/// الأرقام جاية من مسارات موجودة: `portal/car-account` و`portal/car-entries`
/// و`portal/repair-payments` (أو `agent/*` للوكيل)، والفلترة بالعربية على السيرفر.
/// التطبيق مابيحسبش ولا بيخزّن أي رقم بنفسه.
class TruckDetailScreen extends StatefulWidget {
  const TruckDetailScreen({super.key, required this.truck, required this.home, this.asAgent = false});

  final FleetTruck truck;
  final PortalHome home;
  final bool asAgent;

  @override
  State<TruckDetailScreen> createState() => _TruckDetailScreenState();
}

class _TruckDetailScreenState extends State<TruckDetailScreen> {
  Future<(CarAccount, List<CarEntry>, List<RepairPayment>)>? _data;
  bool _busy = false;

  AgentService get _svc => ServicesScope.of(context).agent;
  String get _code => widget.truck.code;

  Future<(CarAccount, List<CarEntry>, List<RepairPayment>)> _load() async {
    final acc = await _svc.carAccount(asAgent: widget.asAgent, truck: _code);
    final entries = await _svc.carEntries(asAgent: widget.asAgent, truck: _code);
    final repairs = await _svc.repairPayments(asAgent: widget.asAgent, truck: _code);
    return (acc, entries, repairs);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _data ??= _load();
  }

  void _reload() => setState(() => _data = _load());

  Future<void> _run(Future<void> Function() job, {String? done}) async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await job();
      if (done != null) messenger.showSnackBar(SnackBar(content: Text(done)));
      _reload();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// النقلات اللي على العربية دي، من نفس اللي ظاهر في رئيسية المالك.
  List<Shipment> get _trips => widget.home.shipments
      .where((s) => s.plate == widget.truck.headPlate || s.plate == _code)
      .toList();

  Future<void> _addEntry(CarAccount acc) async {
    final cats = acc.expenseCategories;
    if (cats.isEmpty) return showError(context, 'مفيش بنود مصاريف متاحة.');
    final amount = TextEditingController(), note = TextEditingController();
    var category = cats.first;
    var kind = 'expense';
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheet) {
          final list = kind == 'expense' ? acc.expenseCategories : acc.incomeCategories;
          category = list.contains(category) ? category : (list.isEmpty ? '' : list.first);
          return Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('قيد جديد على ${widget.truck.headPlate.isEmpty ? _code : widget.truck.headPlate}', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 8),
              SegmentedButton<String>(
                segments: const [ButtonSegment(value: 'expense', label: Text('مصروف')), ButtonSegment(value: 'income', label: Text('إيراد'))],
                selected: {kind},
                onSelectionChanged: (s) => setSheet(() => kind = s.first),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                key: ValueKey('cat-$kind'),
                initialValue: category.isEmpty ? null : category,
                decoration: const InputDecoration(labelText: 'البند'),
                items: [for (final c in list) DropdownMenuItem(value: c, child: Text(c))],
                onChanged: (v) => setSheet(() => category = v ?? category),
              ),
              const SizedBox(height: 8),
              TextField(controller: amount, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'المبلغ (ج.م)')),
              const SizedBox(height: 8),
              TextField(controller: note, decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)')),
              const SizedBox(height: 12),
              FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('سجّل')),
            ]),
          );
        },
      ),
    );
    final a = double.tryParse(normalizeDigits(amount.text.trim()));
    final n = note.text.trim();
    amount.dispose();
    note.dispose();
    if (ok != true || !mounted) return;
    if (a == null || a <= 0 || category.isEmpty) return showError(context, 'اكتب المبلغ واختار البند.');
    await _run(() => _svc.addCarEntry(asAgent: widget.asAgent, truck: _code, kind: kind, category: category, amount: a, note: n), done: 'اتسجّل');
  }

  Future<void> _addRepair() async {
    final workshop = TextEditingController(), desc = TextEditingController(), amount = TextEditingController(), date = TextEditingController();
    var status = repairPaymentStatuses.first;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('دفعة صيانة على ${widget.truck.headPlate.isEmpty ? _code : widget.truck.headPlate}', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 8),
            TextField(controller: workshop, decoration: const InputDecoration(labelText: 'الورشة')),
            const SizedBox(height: 8),
            TextField(controller: desc, decoration: const InputDecoration(labelText: 'اتعمل إيه (اختياري)')),
            const SizedBox(height: 8),
            TextField(controller: amount, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'المبلغ (ج.م)')),
            const SizedBox(height: 8),
            TextField(controller: date, decoration: const InputDecoration(labelText: 'التاريخ', hintText: '2026-12-08')),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: status,
              decoration: const InputDecoration(labelText: 'حالة السداد'),
              items: [for (final s in repairPaymentStatuses) DropdownMenuItem(value: s, child: Text(s))],
              onChanged: (v) => setSheet(() => status = v ?? status),
            ),
            const SizedBox(height: 12),
            FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('سجّل')),
          ]),
        ),
      ),
    );
    final a = double.tryParse(normalizeDigits(amount.text.trim()));
    final w = workshop.text.trim(), d = desc.text.trim(), dt = normalizeDigits(date.text.trim());
    workshop.dispose();
    desc.dispose();
    amount.dispose();
    date.dispose();
    if (ok != true || !mounted) return;
    if (w.length < 2 || a == null || a <= 0) return showError(context, 'اكتب الورشة والمبلغ.');
    await _run(
      () => _svc.addRepairPayment(asAgent: widget.asAgent, truck: _code, date: dt, workshop: w, description: d, amount: a, status: status),
      done: 'اتسجّلت دفعة الصيانة',
    );
  }

  Future<void> _voidEntry(CarEntry e) async {
    final reason = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('سبب إلغاء القيد'),
        content: TextField(controller: reason, autofocus: true, decoration: const InputDecoration(hintText: 'السبب (٣ حروف على الأقل)')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('رجوع')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('الغي')),
        ],
      ),
    );
    final why = reason.text.trim();
    reason.dispose();
    if (ok != true || !mounted || why.length < 3) return;
    await _run(() => _svc.voidCarEntry(e.id, why, asAgent: widget.asAgent), done: 'اتلغى القيد');
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.truck;
    final trips = _trips;
    return DefaultTabController(
      length: 5,
      child: Column(children: [
        _TruckHeader(truck: t, trips: trips),
        const TabBar(isScrollable: true, tabs: [Tab(text: 'الربح'), Tab(text: 'النقلات'), Tab(text: 'المصاريف'), Tab(text: 'الصيانة'), Tab(text: 'السواقين')]),
        Expanded(
          child: FutureBuilder<(CarAccount, List<CarEntry>, List<RepairPayment>)>(
            future: _data,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
              if (snap.hasError) {
                final e = snap.error;
                return ListView(padding: const EdgeInsets.all(16), children: [
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.cloud_off),
                      title: Text(e is AuthException ? e.messageAr : 'ما قدرناش نجيب حساب العربية. جرّب تاني.'),
                      trailing: TextButton(onPressed: _reload, child: const Text('جرّب تاني')),
                    ),
                  ),
                ]);
              }
              final (acc, entries, repairs) = snap.data!;
              final summary = acc.trucks.isEmpty ? null : acc.trucks.first;
              return TabBarView(children: [
                _ProfitTab(account: acc, summary: summary, trips: trips.length, note: acc.note, reload: () async => _reload()),
                _TripsTab(trips: trips, plate: t.headPlate),
                _ExpensesTab(account: acc, summary: summary, entries: entries, busy: _busy, onAdd: () => _addEntry(acc), onVoid: _voidEntry),
                _RepairsTab(repairs: repairs, busy: _busy, onAdd: _addRepair),
                _DriversTab(trips: trips),
              ]);
            },
          ),
        ),
      ]),
    );
  }
}

// ------------------------------------------------------------------ العنوان

class _TruckHeader extends StatelessWidget {
  const _TruckHeader({required this.truck, required this.trips});

  final FleetTruck truck;
  final List<Shipment> trips;

  @override
  Widget build(BuildContext context) {
    final current = trips.where((s) => s.stage >= 0 && s.stage < 3).toList();
    final driver = current.isNotEmpty && current.first.driverName.isNotEmpty ? current.first.driverName : '';
    final tone = truck.approval == 'معتمد' ? DzColors.success : truck.approval == 'مرفوض' ? DzColors.danger : DzColors.warning;
    final bits = [
      truck.type,
      truck.approval,
      'الرخص: ${truck.licenseStatus}',
      if (truck.daysLeft != null) 'باقي ${truck.daysLeft} يوم',
      if (driver.isNotEmpty) 'السواق دلوقتي: $driver',
    ].where((x) => x.isNotEmpty).join(' · ');
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      color: DzColors.surfaceCard,
      child: Row(children: [
        Icon(Icons.local_shipping_outlined, color: tone, size: 28),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(truck.headPlate.isEmpty ? truck.code : truck.headPlate, style: const TextStyle(color: DzColors.paper, fontWeight: FontWeight.w800, fontSize: 18)),
            const SizedBox(height: 4),
            Text(bits, style: const TextStyle(color: DzColors.muted, fontSize: 12)),
          ]),
        ),
      ]),
    );
  }
}

// ------------------------------------------------------------------ الربح

class _ProfitTab extends StatelessWidget {
  const _ProfitTab({required this.account, required this.summary, required this.trips, required this.note, required this.reload});

  final CarAccount account;
  final CarTruckSummary? summary;
  final int trips;
  final String note;
  final Future<void> Function() reload;

  @override
  Widget build(BuildContext context) {
    final s = summary;
    if (s == null) {
      return ListView(padding: const EdgeInsets.all(16), children: [
        const Card(child: ListTile(leading: Icon(Icons.info_outline), title: Text('العربية دي مش على حسابك'), subtitle: Text('الحساب الخاص بيتفتح للعربيات المسجّلة باسمك أو اللي بتديرها.'))),
      ]);
    }
    return RefreshIndicator(
      onRefresh: reload,
      child: ListView(padding: const EdgeInsets.all(16), children: [
        StatsCard(title: 'ربح العربية', trailing: '$trips نقلة', stats: [(_money(s.income), 'الدخل'), (_money(s.expenses), 'المصاريف'), (_money(s.profit), 'الربح')]),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('الدخل جاي منين', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 8),
              _kv('نقلات ديزل (${s.diziTrips} نقلة)', s.fromDiziel),
              _kv('نقلات خارجية', s.external),
              _kv('إيرادات مسجّلة بإيدك', s.manual),
              const Divider(height: 20),
              _kv('إجمالي الدخل', s.income, bold: true),
              const SizedBox(height: 8),
              _kv('المصاريف', s.expenses),
              const Divider(height: 20),
              _kv('الربح', s.profit, bold: true),
              if (s.profitPerTrip != null) ...[
                const SizedBox(height: 8),
                _kv('الربح في النقلة (متوسط)', s.profitPerTrip!, muted: true),
              ],
            ]),
          ),
        ),
        if (note.isNotEmpty) ...[
          const SizedBox(height: 12),
          Text(note, style: const TextStyle(color: DzColors.muted, fontSize: 12)),
        ],
      ]),
    );
  }
}

// ------------------------------------------------------------------ النقلات

class _TripsTab extends StatelessWidget {
  const _TripsTab({required this.trips, required this.plate});

  final List<Shipment> trips;
  final String plate;

  @override
  Widget build(BuildContext context) {
    if (trips.isEmpty) {
      return const ComingNext(
        icon: Icons.route_outlined,
        title: 'مفيش نقلات على العربية دي',
        message: 'أول ما العربية تاخد نقلة، هتلاقيها هنا بتفاصيلها والسواق اللي ساقها.',
      );
    }
    final live = trips.where((s) => s.stage >= 0 && s.stage < 3).length;
    return ListView(padding: const EdgeInsets.all(16), children: [
      StatsCard(title: 'نقلات العربية', trailing: plate.isEmpty ? null : plate, stats: [('${trips.length}', 'نقلة'), ('$live', 'شغالة دلوقتي'), ('${trips.where((s) => s.stage >= 3).length}', 'خلصت')]),
      const SizedBox(height: 16),
      for (final s in trips)
        Card(
          child: ListTile(
            leading: const Icon(Icons.route_outlined),
            title: Text(s.routeAr),
            subtitle: Text([s.status, if (s.driverName.isNotEmpty) 'السواق: ${s.driverName}', if (s.cargo.isNotEmpty) s.cargo].where((x) => x.isNotEmpty).join(' · ')),
            trailing: s.code.isEmpty ? null : CodeText(s.code, style: const TextStyle(fontSize: 11, color: DzColors.muted)),
          ),
        ),
    ]);
  }
}

// ------------------------------------------------------------------ المصاريف

class _ExpensesTab extends StatelessWidget {
  const _ExpensesTab({required this.account, required this.summary, required this.entries, required this.busy, required this.onAdd, required this.onVoid});

  final CarAccount account;
  final CarTruckSummary? summary;
  final List<CarEntry> entries;
  final bool busy;
  final VoidCallback onAdd;
  final Future<void> Function(CarEntry) onVoid;

  @override
  Widget build(BuildContext context) {
    final byCat = summary?.byCategory ?? const <String, double>{};
    final sorted = byCat.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
    final max = sorted.isEmpty ? 0.0 : sorted.first.value;
    return ListView(padding: const EdgeInsets.all(16), children: [
      FilledButton.icon(onPressed: busy ? null : onAdd, icon: const Icon(Icons.add), label: const Text('سجّل مصروف أو إيراد')),
      const SizedBox(height: 12),
      if (sorted.isEmpty)
        const Card(child: ListTile(leading: Icon(Icons.receipt_long_outlined), title: Text('مفيش مصاريف مسجّلة'), subtitle: Text('سجّل وقود، صيانة، إطارات… عشان تعرف العربية بتاكل كام.')))
      else
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('المصاريف بالبند', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 12),
              for (final e in sorted) ...[
                Row(children: [Expanded(child: Text(e.key)), Text(_money(e.value), style: const TextStyle(fontWeight: FontWeight.w700))]),
                const SizedBox(height: 6),
                ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: LinearProgressIndicator(value: max <= 0 ? 0 : (e.value / max).clamp(0, 1), minHeight: 6, backgroundColor: DzColors.raised, color: DzColors.accent),
                ),
                const SizedBox(height: 10),
              ],
              const Divider(height: 20),
              Row(children: [const Expanded(child: Text('الإجمالي')), Text(_money(summary?.expenses ?? account.expenses), style: const TextStyle(fontWeight: FontWeight.w800))]),
            ]),
          ),
        ),
      const SizedBox(height: 16),
      Text('آخر القيود', style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 8),
      if (entries.isEmpty)
        const Text('مفيش قيود لسه.', style: TextStyle(color: DzColors.muted))
      else
        for (final e in entries.take(40))
          Card(
            child: ListTile(
              leading: Icon(e.isExpense ? Icons.arrow_upward : Icons.arrow_downward, color: e.isExpense ? DzColors.danger : DzColors.success),
              title: Text('${e.category} — ${_money(e.amount)}'),
              subtitle: Text([e.date, if (e.note.isNotEmpty) e.note, if (!e.mine) 'مسجّل من الطرف التاني'].where((x) => x.isNotEmpty).join(' · ')),
              trailing: e.canVoid ? IconButton(icon: const Icon(Icons.undo), tooltip: 'الغي القيد', onPressed: busy ? null : () => onVoid(e)) : null,
            ),
          ),
    ]);
  }
}

// ------------------------------------------------------------------ الصيانة

class _RepairsTab extends StatelessWidget {
  const _RepairsTab({required this.repairs, required this.busy, required this.onAdd});

  final List<RepairPayment> repairs;
  final bool busy;
  final VoidCallback onAdd;

  Color _tone(String s) => s == 'مدفوع' ? DzColors.success : s == 'مدفوع جزئيًا' ? DzColors.warning : DzColors.danger;

  @override
  Widget build(BuildContext context) {
    final total = repairs.fold<double>(0, (a, r) => a + r.amount);
    final unpaid = repairs.where((r) => !r.isPaid).fold<double>(0, (a, r) => a + r.amount);
    return ListView(padding: const EdgeInsets.all(16), children: [
      FilledButton.icon(onPressed: busy ? null : onAdd, icon: const Icon(Icons.build_outlined), label: const Text('سجّل دفعة صيانة')),
      const SizedBox(height: 12),
      if (repairs.isEmpty)
        const Card(child: ListTile(leading: Icon(Icons.build_circle_outlined), title: Text('مفيش دفعات صيانة مسجّلة'), subtitle: Text('كل ورشة ودفعة تتسجل هنا بحالتها، وتعرف العربية كلفتك كام.')))
      else ...[
        StatsCard(title: 'الصيانة', trailing: '${repairs.length} دفعة', stats: [(_money(total), 'إجمالي'), (_money(unpaid), 'لسه متدفعش'), ('${repairs.where((r) => r.isPaid).length}', 'خلّصت')]),
        const SizedBox(height: 16),
        for (final r in repairs)
          Card(
            child: ListTile(
              leading: Icon(Icons.build_circle_outlined, color: _tone(r.status)),
              title: Text('${r.workshop} — ${_money(r.amount)}'),
              subtitle: Text([r.date, if (r.description.isNotEmpty) r.description].where((x) => x.isNotEmpty).join(' · ')),
              trailing: Text(r.status, style: TextStyle(color: _tone(r.status), fontSize: 12, fontWeight: FontWeight.w700)),
            ),
          ),
      ],
    ]);
  }
}

// ------------------------------------------------------------------ السواقين

class _DriversTab extends StatelessWidget {
  const _DriversTab({required this.trips});

  final List<Shipment> trips;

  @override
  Widget build(BuildContext context) {
    final seen = <String, ({int trips, String phone, bool live})>{};
    for (final s in trips) {
      final name = s.driverName.trim();
      if (name.isEmpty) continue;
      final prev = seen[name];
      final live = s.stage >= 0 && s.stage < 3;
      seen[name] = (trips: (prev?.trips ?? 0) + 1, phone: prev?.phone.isNotEmpty == true ? prev!.phone : s.driverPhone, live: (prev?.live ?? false) || live);
    }
    final rows = seen.entries.toList()..sort((a, b) => b.value.trips.compareTo(a.value.trips));
    if (rows.isEmpty) {
      return const ComingNext(
        icon: Icons.person_outline,
        title: 'مفيش سواق اتسجل على العربية دي',
        message: 'لما العربية تاخد نقلة بسواق، اسمه ورقمه هيظهروا هنا.',
      );
    }
    return ListView(padding: const EdgeInsets.all(16), children: [
      for (final r in rows)
        Card(
          child: ListTile(
            leading: Icon(Icons.badge_outlined, color: r.value.live ? DzColors.success : DzColors.muted),
            title: Text(r.key),
            subtitle: Text([if (r.value.phone.isNotEmpty) r.value.phone, '${r.value.trips} نقلة على العربية دي', if (r.value.live) 'على نقلة شغالة دلوقتي'].join(' · ')),
          ),
        ),
      const SizedBox(height: 12),
      const Text('السواقين هنا هم اللي ساقوا العربية فعلاً في نقلات مسجّلة.', style: TextStyle(color: DzColors.muted, fontSize: 12)),
    ]);
  }
}

// ------------------------------------------------------------------ أدوات

String _money(double v) {
  final neg = v < 0;
  final abs = v.abs();
  final s = abs == abs.roundToDouble() ? abs.toInt().toString() : abs.toStringAsFixed(2);
  final parts = s.split('.');
  final whole = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
  return '${neg ? '-' : ''}${parts.length > 1 ? '$whole.${parts[1]}' : whole} ج.م';
}

Widget _kv(String label, double value, {bool bold = false, bool muted = false}) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(children: [
        Expanded(child: Text(label, style: TextStyle(color: muted ? DzColors.muted : null))),
        Text(_money(value), style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w600, color: muted ? DzColors.muted : null)),
      ]),
    );
