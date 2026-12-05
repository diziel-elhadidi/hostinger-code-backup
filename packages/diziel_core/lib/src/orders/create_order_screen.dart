import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../app/services.dart';
import '../auth/auth_controller.dart';
import '../theme/app_theme.dart';
import '../validation/egypt.dart';
import '../widgets/common.dart';
import 'order.dart';
import '../auth/auth_repository.dart';

/// New order: now or booked, local or international, single / bulk /
/// contract, vehicle and body, parcels with dimensions and prices, merged
/// return leg, and the mandatory costs section (approved design, 27 Nov 2026).
class CreateOrderScreen extends StatefulWidget {
  const CreateOrderScreen({super.key});

  @override
  State<CreateOrderScreen> createState() => _CreateOrderScreenState();
}

class _CreateOrderScreenState extends State<CreateOrderScreen> {
  final _draft = OrderDraft();
  final _pickup = TextEditingController();
  final _dropoff = TextEditingController();
  final _permits = TextEditingController();
  final _detentionRate = TextEditingController(text: '$defaultDetentionPerDayEgp');
  final _retPickup = TextEditingController();
  final _retDropoff = TextEditingController();
  final _retCargo = TextEditingController();
  final _retWeight = TextEditingController();
  final _retPrice = TextEditingController();
  final _cargo = TextEditingController();
  final _tons = TextEditingController();
  Future<List<String>>? _truckTypes;
  bool _withReturn = false;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_cargo, _tons, _pickup, _dropoff, _permits, _detentionRate, _retPickup, _retDropoff, _retCargo, _retWeight, _retPrice]) {
      c.dispose();
    }
    super.dispose();
  }

  void _syncText() {
    _draft
      ..pickup = _pickup.text
      ..dropoff = _dropoff.text
      ..cargo = _cargo.text
      ..tons = double.tryParse(normalizeDigits(_tons.text)) ?? 0;
    final t = _draft.terms;
    _draft.terms = OrderTerms(
      roadExpenses: t.roadExpenses,
      loadingUnloading: t.loadingUnloading,
      permits: _permits.text,
      customs: _draft.scope == OrderScope.international ? (t.customs ?? CostParty.client) : null,
      detentionAgreed: t.detentionAgreed,
      detentionPerDayEgp: int.tryParse(normalizeDigits(_detentionRate.text)) ?? defaultDetentionPerDayEgp,
    );
    _draft.returnLeg = _withReturn
        ? ReturnLeg(
            pickup: _retPickup.text,
            dropoff: _retDropoff.text,
            cargo: _retCargo.text,
            weightTons: double.tryParse(normalizeDigits(_retWeight.text)) ?? 0,
            priceEgp: int.tryParse(normalizeDigits(_retPrice.text)) ?? 0,
          )
        : null;
  }

  void _setTerms({CostParty? road, CostParty? loading, CostParty? customs, bool? detentionAgreed}) {
    final t = _draft.terms;
    setState(() => _draft.terms = OrderTerms(
          roadExpenses: road ?? t.roadExpenses,
          loadingUnloading: loading ?? t.loadingUnloading,
          permits: t.permits,
          customs: customs ?? t.customs,
          detentionAgreed: detentionAgreed ?? t.detentionAgreed,
          detentionPerDayEgp: t.detentionPerDayEgp,
        ));
  }

  Future<void> _pickSchedule() async {
    final now = DateTime.now();
    final date = await showDatePicker(context: context, firstDate: now, lastDate: now.add(const Duration(days: 120)), initialDate: now);
    if (date == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 8, minute: 0));
    if (time == null) return;
    setState(() => _draft.scheduledAt = DateTime(date.year, date.month, date.day, time.hour, time.minute));
  }

  Future<void> _addParcel([int? index]) async {
    final parcel = await showModalBottomSheet<Parcel>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _ParcelEditor(initial: index == null ? null : _draft.parcels[index]),
    );
    if (parcel == null) return;
    setState(() => index == null ? _draft.parcels.add(parcel) : _draft.parcels[index] = parcel);
  }

  Future<void> _submit() async {
    _syncText();
    final errors = _draft.validate();
    if (errors.isNotEmpty) {
      await showModalBottomSheet<void>(
        context: context,
        builder: (context) => SafeArea(
          child: ListView(
            shrinkWrap: true,
            padding: const EdgeInsets.all(20),
            children: [
              Text('ناقص كام حاجة قبل الإرسال', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 8),
              for (final e in errors)
                ListTile(
                  dense: true,
                  leading: const Icon(Icons.error_outline, color: DzColors.danger),
                  title: Text(e),
                ),
            ],
          ),
        ),
      );
      return;
    }
    final services = ServicesScope.of(context);
    final account = AuthScope.of(context).account!;
    final navigator = Navigator.of(context);
    setState(() => _busy = true);
    try {
      final order = await services.orders.create(account.id, _draft);
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          icon: const Icon(Icons.check_circle, color: DzColors.success, size: 48),
          title: const Text('اتبعت طلبك'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CodeText(order.code, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 8),
              const Text('فريق التشغيل هيراجع الطلب، وبعدها هيوصلك عرض عربيات تختار منها.', textAlign: TextAlign.center),
            ],
          ),
          actions: [FilledButton(onPressed: () => Navigator.pop(context), child: const Text('تمام'))],
        ),
      );
      navigator.pop(order);
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _section(String title, List<Widget> children, {IconData? icon}) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(children: [
                if (icon != null) ...[Icon(icon, size: 20), const SizedBox(width: 8)],
                Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
              ]),
              const SizedBox(height: 12),
              ...children,
            ],
          ),
        ),
      );

  Widget _choice<T>(List<T> values, T selected, String Function(T) label, ValueChanged<T> onChanged) => Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final v in values)
            ChoiceChip(label: Text(label(v)), selected: v == selected, onSelected: (_) => setState(() => onChanged(v))),
        ],
      );

  @override
  Widget build(BuildContext context) {
    final d = _draft;
    return Scaffold(
      appBar: AppBar(title: const Text('طلب جديد')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 120),
        children: [
          _section('التوقيت والنطاق', icon: Icons.schedule, [
            _choice(OrderTiming.values, d.timing, (v) => v.labelAr, (v) => d.timing = v),
            if (d.timing == OrderTiming.book) ...[
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: _pickSchedule,
                icon: const Icon(Icons.event),
                label: Text(d.scheduledAt == null
                    ? 'اختار ميعاد التحميل'
                    : '${d.scheduledAt!.day}/${d.scheduledAt!.month} الساعة ${d.scheduledAt!.hour}:${d.scheduledAt!.minute.toString().padLeft(2, '0')}'),
              ),
            ],
            const SizedBox(height: 12),
            _choice(OrderScope.values, d.scope, (v) => v.labelAr, (v) => d.scope = v),
            const SizedBox(height: 12),
            _choice(OrderKind.values, d.kind, (v) => v.labelAr, (v) {
              d.kind = v;
              if (v != OrderKind.single && d.trucks < 2) d.trucks = 2;
            }),
            if (d.kind != OrderKind.single) ...[
              const SizedBox(height: 12),
              Row(children: [
                const Expanded(child: Text('عدد العربيات')),
                IconButton.outlined(onPressed: d.trucks > 2 ? () => setState(() => d.trucks--) : null, icon: const Icon(Icons.remove)),
                Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text('${d.trucks}', style: Theme.of(context).textTheme.titleLarge)),
                IconButton.outlined(onPressed: () => setState(() => d.trucks++), icon: const Icon(Icons.add)),
              ]),
            ],
          ]),
          _section('من فين لفين', icon: Icons.route, [
            TextField(controller: _pickup, decoration: const InputDecoration(labelText: 'مكان التحميل', prefixIcon: Icon(Icons.trip_origin))),
            const SizedBox(height: 12),
            TextField(controller: _dropoff, decoration: const InputDecoration(labelText: 'مكان التسليم', prefixIcon: Icon(Icons.place))),
          ]),
          _section('الحمولة', icon: Icons.scale_outlined, [
            TextField(
              controller: _cargo,
              decoration: const InputDecoration(labelText: 'نوع البضاعة', hintText: 'مثلاً: حديد، أسمنت، معدات'),
              onChanged: (v) => d.cargo = v,
            ),
            const SizedBox(height: 12),
            _numberField(_tons, 'الحمولة بالطن (للعربية الواحدة)'),
          ]),
          // البضاعة والحمولة الأول، لأنهم اللي بيحددوا العربية المناسبة.
          _section('نوع العربية', icon: Icons.local_shipping, [
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Text('اختار النوع اللي يناسب البضاعة والحمولة اللي فوق.', style: TextStyle(color: DzColors.muted)),
            ),
            FutureBuilder<List<String>>(
              future: _truckTypes ??= ServicesScope.of(context).catalog.truckTypes(),
              builder: (context, snap) {
                if (snap.hasError) return const Text('ما قدرناش نجيب أنواع العربيات. اسحب الصفحة لتحت وجرّب تاني.');
                if (!snap.hasData) return const LinearProgressIndicator();
                return _choice<String?>(snap.data!, d.vehicleType, (v) => v ?? '', (v) => d.vehicleType = v);
              },
            ),
          ]),
          _section('تفاصيل الطرود (اختياري) · ${d.parcels.length}', icon: Icons.inventory_2_outlined, [
            for (var i = 0; i < d.parcels.length; i++)
              Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  title: Text('طرد ${i + 1}: ${d.parcels[i].description}'),
                  subtitle: Text(
                      '${_n(d.parcels[i].lengthM)}×${_n(d.parcels[i].widthM)}×${_n(d.parcels[i].heightM)} م · ${d.parcels[i].count} قطعة · ${_n(d.parcels[i].weightTons)} طن · ${_n(d.parcels[i].volumeM3)} م³'),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text('${_money(d.parcels[i].priceEgp)} ج.م', style: const TextStyle(fontWeight: FontWeight.w800)),
                      InkWell(
                        onTap: () => setState(() => d.parcels.removeAt(i)),
                        child: const Text('حذف', style: TextStyle(color: DzColors.danger)),
                      ),
                    ],
                  ),
                  onTap: () => _addParcel(i),
                ),
              ),
            OutlinedButton.icon(onPressed: _addParcel, icon: const Icon(Icons.add), label: const Text('ضيف طرد')),
            if (d.parcels.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text('الإجمالي: ${_n(d.totalWeightTons)} طن · ${_n(d.totalVolumeM3)} م³', textAlign: TextAlign.center),
              ),
            const SizedBox(height: 8),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: d.hazardous,
              title: const Text('فيها مواد خطرة؟'),
              subtitle: const Text('المواد الخطرة مش متاحة على المنصة حالياً'),
              onChanged: (v) => setState(() => d.hazardous = v),
            ),
          ]),
          _section('راجعة مدمجة', icon: Icons.u_turn_left, [
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: _withReturn,
              title: const Text('عندك حمولة رجوع لنفس العربية؟'),
              subtitle: const Text('لو عندك حمولة عودة، اكتب تفاصيلها كاملة'),
              onChanged: (v) => setState(() => _withReturn = v),
            ),
            if (_withReturn) ...[
              TextField(controller: _retPickup, decoration: const InputDecoration(labelText: 'تحميل الراجعة من')),
              const SizedBox(height: 8),
              TextField(controller: _retDropoff, decoration: const InputDecoration(labelText: 'تسليم الراجعة في')),
              const SizedBox(height: 8),
              TextField(controller: _retCargo, decoration: const InputDecoration(labelText: 'نوع البضاعة')),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: _numberField(_retWeight, 'الوزن (طن)')),
                const SizedBox(width: 8),
                Expanded(child: _numberField(_retPrice, 'سعرك للراجعة (ج.م)')),
              ]),
            ],
          ]),
          _section('المصاريف والعطلات والتصاريح (إلزامي)', icon: Icons.receipt_long, [
            const Text('مصاريف الطريق (كارتات وموازين)'),
            const SizedBox(height: 6),
            _choice(CostParty.values, d.terms.roadExpenses, (v) => v.labelAr, (v) => _setTerms(road: v)),
            const SizedBox(height: 12),
            const Text('التحميل والتعتيق والتفريغ'),
            const SizedBox(height: 6),
            _choice(CostParty.values, d.terms.loadingUnloading, (v) => v.labelAr, (v) => _setTerms(loading: v)),
            if (d.scope == OrderScope.international) ...[
              const SizedBox(height: 12),
              const Text('التخليص الجمركي ورسوم المنفذ'),
              const SizedBox(height: 6),
              _choice(CostParty.values, d.terms.customs ?? CostParty.client, (v) => v.labelAr, (v) => _setTerms(customs: v)),
            ],
            const SizedBox(height: 12),
            TextField(controller: _permits, decoration: const InputDecoration(labelText: 'تصاريح مطلوبة (ميناء، مصنع ...)', hintText: 'سيبها فاضية لو مفيش')),
            const SizedBox(height: 12),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: d.terms.detentionAgreed,
              title: const Text('اتفقنا على سعر العطلة'),
              subtitle: Text(d.terms.detentionAgreed
                  ? 'اكتب سعر اليوم المتفق عليه'
                  : 'لو مفيش اتفاق، أيام الانتظار الزيادة في التحميل أو التعتيق بتتحسب حسب الشروط والأحكام'),
              onChanged: (v) => _setTerms(detentionAgreed: v),
            ),
            if (d.terms.detentionAgreed) _numberField(_detentionRate, 'سعر يوم العطلة (ج.م)'),
          ]),
          Container(
            margin: const EdgeInsets.only(top: 4),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: DzColors.surfaceCard, borderRadius: BorderRadius.circular(22), border: Border.all(color: DzColors.border)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(d.initialPriceEgp > 0 ? 'سعر استرشادي: ${_money(d.initialPriceEgp)} ج.م' : 'السعر هيوصلك بعد المراجعة',
                    style: const TextStyle(color: DzColors.paper, fontSize: 20, fontWeight: FontWeight.w900)),
                const SizedBox(height: 4),
                const Text('فريق Diziel بيراجع طلبك ويبعتلك عروض العربيات بسعرها النهائي، وانت تختار.',
                    style: TextStyle(color: DzColors.muted)),
              ],
            ),
          ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: FilledButton(
            onPressed: _busy ? null : _submit,
            child: _busy
                ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                : Text('إرسال الطلب (${d.scope.labelAr} · ${d.kind.labelAr})'),
          ),
        ),
      ),
    );
  }

  Widget _numberField(TextEditingController c, String label) => TextField(
        controller: c,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9٠-٩.]'))],
        decoration: InputDecoration(labelText: label),
        onChanged: (_) => setState(_syncText),
      );
}

String _n(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

String _money(int v) => v.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');

class _ParcelEditor extends StatefulWidget {
  const _ParcelEditor({this.initial});

  final Parcel? initial;

  @override
  State<_ParcelEditor> createState() => _ParcelEditorState();
}

class _ParcelEditorState extends State<_ParcelEditor> {
  late final _desc = TextEditingController(text: widget.initial?.description);
  late final _l = TextEditingController(text: widget.initial?.lengthM.toString());
  late final _w = TextEditingController(text: widget.initial?.widthM.toString());
  late final _h = TextEditingController(text: widget.initial?.heightM.toString());
  late final _weight = TextEditingController(text: widget.initial?.weightTons.toString());
  late final _count = TextEditingController(text: (widget.initial?.count ?? 1).toString());
  late final _price = TextEditingController(text: widget.initial?.priceEgp.toString());
  String? _error;

  double _d(TextEditingController c) => double.tryParse(normalizeDigits(c.text)) ?? 0;

  @override
  Widget build(BuildContext context) {
    Widget num(TextEditingController c, String label) => Expanded(
          child: TextField(
            controller: c,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(labelText: label),
          ),
        );
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.all(20),
        children: [
          Text(widget.initial == null ? 'طرد جديد' : 'تعديل الطرد', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          TextField(controller: _desc, decoration: const InputDecoration(labelText: 'وصف الطرد', hintText: 'مثلاً: بالتات سيراميك')),
          const SizedBox(height: 12),
          Row(children: [num(_l, 'الطول (م)'), const SizedBox(width: 8), num(_w, 'العرض (م)'), const SizedBox(width: 8), num(_h, 'الارتفاع (م)')]),
          const SizedBox(height: 12),
          Row(children: [num(_weight, 'الوزن الكلي (طن)'), const SizedBox(width: 8), num(_count, 'العدد')]),
          const SizedBox(height: 12),
          TextField(
            controller: _price,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'سعرك المبدئي للطرد (ج.م)'),
          ),
          if (_error != null)
            Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: const TextStyle(color: DzColors.danger))),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: () {
              final p = Parcel(
                description: _desc.text,
                lengthM: _d(_l),
                widthM: _d(_w),
                heightM: _d(_h),
                weightTons: _d(_weight),
                count: int.tryParse(normalizeDigits(_count.text)) ?? 0,
                priceEgp: int.tryParse(normalizeDigits(_price.text)) ?? 0,
              );
              final e = p.validate();
              if (e != null) {
                setState(() => _error = e);
                return;
              }
              Navigator.pop(context, p);
            },
            child: const Text('حفظ الطرد'),
          ),
        ],
      ),
    );
  }
}
