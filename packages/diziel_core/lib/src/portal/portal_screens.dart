import 'dart:typed_data';
import 'dart:async';

import 'package:crypto/crypto.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../api/portal_service.dart';
import 'truck_detail_screen.dart';
import '../app/services.dart';
import '../auth/auth_repository.dart';
import '../notifications/notifications.dart';
import '../search/search.dart';
import '../search/search_filter_bar.dart';
import '../validation/egypt.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';
import '../widgets/common.dart';
import '../widgets/shell.dart';

String egp(num? v) {
  if (v == null) return '—';
  final s = v.round().toString();
  final b = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) b.write(',');
    b.write(s[i]);
  }
  return '$b ج.م';
}

Future<void> _run(BuildContext context, Future<void> Function() job, {String? done}) async {
  final messenger = ScaffoldMessenger.of(context);
  try {
    await job();
    if (done != null) messenger.showSnackBar(SnackBar(content: Text(done)));
  } on AuthException catch (e) {
    if (context.mounted) showError(context, e.messageAr);
  }
}

Future<String?> _askReason(BuildContext context, String title, {String hint = 'السبب', bool required = true}) async {
  final c = TextEditingController();
  final r = await showDialog<String>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: TextField(controller: c, autofocus: true, maxLines: 3, decoration: InputDecoration(labelText: hint)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('رجوع')),
        FilledButton(
          onPressed: () {
            if (required && c.text.trim().isEmpty) return;
            Navigator.pop(context, c.text.trim());
          },
          child: const Text('تأكيد'),
        ),
      ],
    ),
  );
  return r;
}

/// Loads the portal home once and reloads on demand (pull to refresh, after
/// every action).
class PortalLoader extends StatefulWidget {
  const PortalLoader({super.key, required this.builder, this.embedded = false});

  /// Inside another list: no pull-to-refresh, compact loading and errors.
  final bool embedded;

  final Widget Function(BuildContext context, PortalHome home, Future<void> Function() reload) builder;

  @override
  State<PortalLoader> createState() => _PortalLoaderState();
}

class _PortalLoaderState extends State<PortalLoader> {
  Future<PortalHome>? _f;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _f ??= ServicesScope.of(context).portal.home();
  }

  Future<void> _reload() async {
    final f = ServicesScope.of(context).portal.home();
    setState(() => _f = f);
    try {
      await f;
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<PortalHome>(
        future: _f,
        builder: (context, snap) {
          if (snap.hasError && widget.embedded) return const SizedBox.shrink();
          if (!snap.hasData && widget.embedded) return const SizedBox.shrink();
          if (snap.hasError) {
            final msg = snap.error is AuthException ? (snap.error as AuthException).messageAr : 'مش قادرين نوصل للسيرفر';
            return ListView(padding: const EdgeInsets.all(16), children: [
              Card(child: ListTile(leading: const Icon(Icons.cloud_off), title: Text(msg), trailing: TextButton(onPressed: _reload, child: const Text('جرّب تاني')))),
            ]);
          }
          if (!snap.hasData) return const Center(child: CircularProgressIndicator());
          if (widget.embedded) return widget.builder(context, snap.data!, _reload);
          return RefreshIndicator(onRefresh: _reload, child: widget.builder(context, snap.data!, _reload));
        },
      );
}

// ---------------------------------------------------------------- العميل

/// "محتاج قرارك": offers to choose and trucks to approve, shown on the
/// client's home.
class ClientDecisionsCard extends StatelessWidget {
  const ClientDecisionsCard({super.key, required this.home, required this.reload});

  final PortalHome home;
  final Future<void> Function() reload;

  @override
  Widget build(BuildContext context) {
    final offers = home.needChoice, trucks = home.needTruckOk;
    if (offers.isEmpty && trucks.isEmpty) return const SizedBox.shrink();
    return Card(
      // Warm brown that stays readable on the dark base (amber on dark was muddy).
      color: const Color(0xFF3A2E1A),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22), side: const BorderSide(color: Color(0xFF6B5427))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const ListTile(leading: Icon(Icons.how_to_reg_outlined, color: DzColors.amber), title: Text('محتاج قرارك', style: TextStyle(fontWeight: FontWeight.w800))),
        for (final r in offers)
          ListTile(
            leading: const Icon(Icons.local_offer_outlined, color: DzColors.blue),
            title: Text('عروض على طلبك ${r.routeAr}'),
            subtitle: Text('${r.offers.where((o) => o.canChoose).length} عرض · أرخص عرض ${egp(r.offers.where((o) => o.canChoose).map((o) => o.price).fold<double?>(null, (a, b) => a == null || b < a ? b : a))}'),
            trailing: const Icon(Icons.chevron_left),
            onTap: () async {
              await pushPage(context, 'اختار العرض', RequestOffersScreen(request: r, canChoose: home.can('offers')));
              await reload();
            },
          ),
        for (final s in trucks)
          ListTile(
            leading: const Icon(Icons.local_shipping_outlined, color: DzColors.blue),
            title: Text('وافق على العربية ${s.plate}'),
            subtitle: Text('${s.routeAr} · السواق ${s.driverName}'),
            trailing: const Icon(Icons.chevron_left),
            onTap: () async {
              await showTruckApproval(context, s);
              await reload();
            },
          ),
      ]),
    );
  }
}

class RequestOffersScreen extends StatefulWidget {
  const RequestOffersScreen({super.key, required this.request, required this.canChoose});

  final ClientRequest request;
  final bool canChoose;

  @override
  State<RequestOffersScreen> createState() => _RequestOffersScreenState();
}

class _RequestOffersScreenState extends State<RequestOffersScreen> {
  final _q = ListQuery<MarketOffer>();
  bool _busy = false;

  static final _groups = <FilterGroup<MarketOffer>>[
    FilterGroup('الحالة', [FilterOption('متاح', (o) => o.canChoose), FilterOption('اخترته', (o) => o.accepted)]),
  ];
  static final _sorts = <SortOption<MarketOffer>>[
    SortOption('الأرخص', (a, b) => a.price.compareTo(b.price)),
    SortOption('الأكتر رحلات', (a, b) => b.trips.compareTo(a.trips)),
  ];

  Future<void> _decide(MarketOffer o, bool accept) async {
    final portal = ServicesScope.of(context).portal;
    String note = '';
    if (accept) {
      final yes = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('تأكيد اختيار العرض'),
          content: Text('هتختار العرض ده بـ ${egp(o.price)} للعربية${o.count > 1 ? ' × ${o.count}' : ''}، قبل الضريبة. السعر بيتثبت لما تأكد.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('رجوع')),
            FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('اختار العرض')),
          ],
        ),
      );
      if (yes != true) return;
    } else {
      final r = await _askReason(context, 'رفض العرض', hint: 'السبب (اختياري)', required: false);
      if (r == null) return;
      note = r;
    }
    if (!mounted) return;
    setState(() => _busy = true);
    await _run(context, () => portal.decideOffer(widget.request.code, o.id, accept: accept, price: o.price, note: note), done: accept ? 'تم اختيار العرض' : 'اترفض العرض');
    if (mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final all = widget.request.offers;
    final shown = _q.apply(all, searchFields: (o) => [egp(o.price), o.availableDate, '${o.trips}'], groups: _groups, sorts: _sorts);
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text(widget.request.routeAr, style: Theme.of(context).textTheme.titleLarge),
      Text([widget.request.cargo, if (widget.request.tons != null) '${widget.request.tons} طن', '${widget.request.trucks} عربية'].where((x) => x.isNotEmpty).join(' · ')),
      const SizedBox(height: 4),
      const Text('السعر النهائي ليك، قبل ضريبة القيمة المضافة 14%. اسم صاحب العربية بيظهر بعد الاتفاق.', style: TextStyle(color: DzColors.muted)),
      const SizedBox(height: 12),
      SearchFilterBar<MarketOffer>(query: _q, onChanged: () => setState(() {}), hint: 'دوّر بالسعر أو التاريخ', total: all.length, shown: shown.length, groups: _groups, sorts: _sorts),
      for (final o in shown)
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Text(egp(o.price), style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900)),
                const Spacer(),
                if (o.accepted) const Chip(label: Text('اخترته'), avatar: Icon(Icons.check, size: 18)),
              ]),
              Text([
                '${o.trips} رحلة مع ديزل',
                if (o.onTime != null) 'في الميعاد ${(o.onTime! * 100).round()}%',
                if (o.availableDate != null) 'متاحة من ${o.availableDate}',
              ].join(' · ')),
              if (o.canChoose && widget.canChoose && !_busy) ...[
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: FilledButton(onPressed: () => _decide(o, true), child: const Text('اختار العرض'))),
                  const SizedBox(width: 8),
                  OutlinedButton(onPressed: () => _decide(o, false), child: const Text('ارفض')),
                ]),
              ],
            ]),
          ),
        ),
      if (!widget.canChoose) const Card(child: ListTile(leading: Icon(Icons.lock_outline), title: Text('اختيار العروض محتاج صلاحية من الشخص المفوَّض في شركتك'))),
    ]);
  }
}

Future<void> showTruckApproval(BuildContext context, Shipment s) async {
  final portal = ServicesScope.of(context).portal;
  final choice = await showModalBottomSheet<bool>(
    context: context,
    showDragHandle: true,
    builder: (context) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('العربية المرشحة لرحلتك', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          Text(s.routeAr),
          const SizedBox(height: 8),
          Text('اللوحة: ${s.plate}${s.trailer.isNotEmpty ? ' · المقطورة ${s.trailer}' : ''}'),
          if (s.truckType.isNotEmpty) Text('النوع: ${s.truckType}'),
          Text('السواق: ${s.driverName}'),
          const SizedBox(height: 16),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('موافق على العربية')),
          const SizedBox(height: 8),
          OutlinedButton(onPressed: () => Navigator.pop(context, false), child: const Text('ارفض واطلب عربية تانية')),
        ]),
      ),
    ),
  );
  if (choice == null || !context.mounted) return;
  var note = '';
  if (!choice) {
    final r = await _askReason(context, 'سبب الرفض', hint: 'عشان نرشّح عربية مناسبة');
    if (r == null) return;
    note = r;
  }
  if (!context.mounted) return;
  await _run(context, () => portal.decideTruck(s.code, ok: choice, note: note), done: choice ? 'وافقت على العربية' : 'اتبعت سبب الرفض لفريق التشغيل');
}

/// "خدمتك": cancel a request, report a problem, send a transfer receipt,
/// with what the client already sent.
class ClientServiceCard extends StatelessWidget {
  const ClientServiceCard({super.key, required this.home, required this.reload});

  final PortalHome home;
  final Future<void> Function() reload;

  @override
  Widget build(BuildContext context) {
    final cancellable = [for (final r in home.requests) if (home.canCancel.contains(r.code)) r];
    return Card(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const ListTile(leading: Icon(Icons.support_agent_outlined), title: Text('خدمتك', style: TextStyle(fontWeight: FontWeight.w800))),
        if (home.can('accounts'))
          ListTile(
            leading: const Icon(Icons.receipt_long_outlined, color: DzColors.success),
            title: const Text('ارفع صورة التحويل'),
            subtitle: Text(home.paymentsSent.isEmpty ? 'بعد ما تحوّل، صوّر الإيصال وابعته لفريق الحسابات' : 'آخر إيصال: ${home.paymentsSent.first.note}'),
            onTap: () async {
              await showPaymentProof(context, home);
              await reload();
            },
          ),
        ListTile(
          leading: const Icon(Icons.report_problem_outlined, color: DzColors.danger),
          title: const Text('بلّغ عن مشكلة'),
          subtitle: Text(home.reports.isEmpty ? 'تأخير، تلف، حادث، أو أي حاجة تانية' : '${home.reports.where((r) => r.status == 'مفتوح').length} بلاغ مفتوح'),
          onTap: () async {
            await showReportProblem(context, home);
            await reload();
          },
        ),
        if (cancellable.isNotEmpty)
          ListTile(
            leading: const Icon(Icons.cancel_outlined),
            title: const Text('الغي طلب'),
            subtitle: const Text('مجاناً، طالما العربية لسه ما اتحددتش'),
            onTap: () async {
              await showCancelRequest(context, cancellable);
              await reload();
            },
          ),
        if (home.reports.isNotEmpty) ...[
          const Divider(height: 1),
          for (final r in home.reports.take(3))
            ListTile(
              dense: true,
              leading: Icon(r.status == 'مفتوح' ? Icons.mark_chat_unread_outlined : Icons.task_alt, color: r.status == 'مفتوح' ? DzColors.warning : DzColors.success),
              title: Text('${r.type}${r.shipment != null ? ' · ${r.shipment}' : ''}'),
              subtitle: Text(r.resolution.isNotEmpty ? 'الحل: ${r.resolution}' : r.status),
            ),
        ],
      ]),
    );
  }
}

Future<void> showCancelRequest(BuildContext context, List<ClientRequest> requests) async {
  final portal = ServicesScope.of(context).portal;
  final pick = requests.length == 1
      ? requests.first
      : await showModalBottomSheet<ClientRequest>(
          context: context,
          builder: (context) => SafeArea(
            child: ListView(shrinkWrap: true, children: [
              const ListTile(title: Text('أنهي طلب عاوز تلغيه؟', style: TextStyle(fontWeight: FontWeight.w800))),
              for (final r in requests) ListTile(title: Text(r.routeAr), subtitle: Text('${r.code} · ${r.state}'), onTap: () => Navigator.pop(context, r)),
            ]),
          ),
        );
  if (pick == null || !context.mounted) return;
  final reason = await _askReason(context, 'إلغاء الطلب ${pick.routeAr}', hint: 'سبب الإلغاء');
  if (reason == null || !context.mounted) return;
  await _run(context, () => portal.cancelRequest(pick.code, reason), done: 'اتلغى الطلب، وفريق ديزل اتبلّغ');
}

Future<void> showReportProblem(BuildContext context, PortalHome home) async {
  final portal = ServicesScope.of(context).portal;
  final details = TextEditingController();
  var type = reportTypes.first;
  String? shipment;
  final ok = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) => StatefulBuilder(
      builder: (context, setSheet) => Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('بلّغ عن مشكلة', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final t in reportTypes) ChoiceChip(label: Text(t), selected: t == type, onSelected: (_) => setSheet(() => type = t)),
          ]),
          if (home.shipments.isNotEmpty) ...[
            const SizedBox(height: 8),
            DropdownButtonFormField<String?>(
              initialValue: shipment,
              decoration: const InputDecoration(labelText: 'الرحلة (لو المشكلة على رحلة)'),
              items: [const DropdownMenuItem<String?>(value: null, child: Text('مش على رحلة معيّنة')), for (final s in home.shipments.take(30)) DropdownMenuItem<String?>(value: s.code, child: Text('${s.code} · ${s.routeAr}'))],
              onChanged: (v) => setSheet(() => shipment = v),
            ),
          ],
          const SizedBox(height: 8),
          TextField(controller: details, maxLines: 4, decoration: const InputDecoration(labelText: 'إيه اللي حصل؟')),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('ابعت البلاغ')),
        ]),
      ),
    ),
  );
  if (ok != true || !context.mounted) return;
  if (details.text.trim().length < 5) return showError(context, 'اكتب تفاصيل المشكلة');
  await _run(context, () async => portal.report(type: type, details: details.text.trim(), shipment: shipment), done: 'اتبعت البلاغ، وفريق ديزل هيتابعه معاك');
}

Future<void> showPaymentProof(BuildContext context, PortalHome home) async {
  final portal = ServicesScope.of(context).portal;
  final amount = TextEditingController(), note = TextEditingController();
  var method = paymentMethods[1];
  String? ref;
  XFile? file;
  final refs = [for (final r in home.requests) r.code, for (final s in home.shipments) s.code];
  final ok = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) => StatefulBuilder(
      builder: (context, setSheet) => Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('ارفع صورة التحويل', style: Theme.of(context).textTheme.titleLarge),
          const Text('فريق الحسابات بيراجع الإيصال ويسجّل الدفعة في حسابك.', style: TextStyle(color: DzColors.muted)),
          const SizedBox(height: 8),
          TextField(controller: amount, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'المبلغ اللي حوّلته (ج.م)')),
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final m in paymentMethods) ChoiceChip(label: Text(m), selected: m == method, onSelected: (_) => setSheet(() => method = m)),
          ]),
          if (refs.isNotEmpty) ...[
            const SizedBox(height: 8),
            DropdownButtonFormField<String?>(
              initialValue: ref,
              decoration: const InputDecoration(labelText: 'على طلب أو رحلة (اختياري)'),
              items: [const DropdownMenuItem<String?>(value: null, child: Text('دفعة على الحساب')), for (final c in refs.take(40)) DropdownMenuItem<String?>(value: c, child: Text(c))],
              onChanged: (v) => setSheet(() => ref = v),
            ),
          ],
          const SizedBox(height: 8),
          TextField(controller: note, decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)')),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () async {
              // من غير imageQuality ولا maxWidth: البايت الأصلي زي ما اتاخد.
              final f = await ImagePicker().pickImage(source: ImageSource.gallery);
              if (f != null) setSheet(() => file = f);
            },
            icon: Icon(file == null ? Icons.image_outlined : Icons.check_circle, color: file == null ? null : DzColors.success),
            label: Text(file == null ? 'اختار صورة الإيصال' : 'اتختارت الصورة'),
          ),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('ابعت للحسابات')),
        ]),
      ),
    ),
  );
  if (ok != true || !context.mounted) return;
  final a = double.tryParse(normalizeDigits(amount.text).replaceAll(',', ''));
  if (a == null || a <= 0) return showError(context, 'اكتب المبلغ اللي حوّلته');
  if (file == null) return showError(context, 'اختار صورة الإيصال');
  final f = file!;
  final name = f.name.contains('.') ? f.name : '${f.name}.jpg';
  await _run(context, () async => portal.sendPayment(amount: a, method: method, ref: ref, note: note.text.trim(), fileName: name, bytes: await f.readAsBytes()), done: 'اتبعت الإيصال لفريق الحسابات');
}

// ---------------------------------------------------------------- صاحب العربية

class SupplierQuotesScreen extends StatefulWidget {
  const SupplierQuotesScreen({super.key, required this.home, required this.reload});

  final PortalHome home;
  final Future<void> Function() reload;

  @override
  State<SupplierQuotesScreen> createState() => _SupplierQuotesScreenState();
}

class _SupplierQuotesScreenState extends State<SupplierQuotesScreen> {
  final _q = ListQuery<SupplierQuote>();
  static final _groups = <FilterGroup<SupplierQuote>>[
    FilterGroup('الحالة', [FilterOption('مطلوب ردّك', (q) => q.open && q.price == null), FilterOption('اتبعت', (q) => q.price != null), FilterOption('اتقفل', (q) => !q.open)]),
  ];
  static final _sorts = <SortOption<SupplierQuote>>[
    SortOption('الأحدث', (a, b) => b.code.compareTo(a.code)),
    SortOption('الأقرب انتهاءً', (a, b) => (a.deadline ?? '9').compareTo(b.deadline ?? '9')),
  ];

  @override
  Widget build(BuildContext context) {
    final all = widget.home.quotes;
    final shown = _q.apply(all, searchFields: (q) => [q.code, q.fromPlace, q.toPlace, q.cargo, q.state], groups: _groups, sorts: _sorts);
    return ListView(padding: const EdgeInsets.all(16), children: [
      SearchFilterBar<SupplierQuote>(query: _q, onChanged: () => setState(() {}), hint: 'دوّر بالمكان أو البضاعة', total: all.length, shown: shown.length, groups: _groups, sorts: _sorts),
      if (all.isEmpty) const Card(child: DzEmptyState(icon: Icons.inbox_outlined, title: 'مفيش طلبات أسعار دلوقتي', line: 'أول ما ديزل تبعتلك طلب هيوصلك إشعار.', compact: true)),
      for (final q in shown)
        Card(
          child: ListTile(
            title: Text(q.routeAr),
            subtitle: Text([
              q.state,
              if (q.cargo.isNotEmpty) q.cargo,
              if (q.tons != null) '${q.tons} طن',
              '${q.trucksNeeded} عربية',
              if (q.target != null) 'السعر المعروض ${egp(q.target)}',
              if (q.price != null) 'سعرك ${egp(q.price)}',
            ].join(' · ')),
            trailing: q.open ? const Icon(Icons.chevron_left) : null,
            onTap: q.open || q.canWithdraw
                ? () async {
                    await showQuoteReply(context, q);
                    await widget.reload();
                  }
                : null,
          ),
        ),
    ]);
  }
}

Future<void> showQuoteReply(BuildContext context, SupplierQuote q, {QuoteReplier? replier}) async {
  final portal = replier ?? ServicesScope.of(context).portal;
  final price = TextEditingController(text: q.price?.round().toString() ?? '');
  final trucks = TextEditingController(text: '${q.trucks > 0 ? q.trucks : 1}');
  var basis = q.basis ?? 'للنقلة';
  final action = await showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) => StatefulBuilder(
      builder: (context, setSheet) => Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(q.routeAr, style: Theme.of(context).textTheme.titleLarge),
          Text([if (q.cargo.isNotEmpty) q.cargo, if (q.tons != null) '${q.tons} طن', '${q.trucksNeeded} عربية', if (q.deadline != null) 'آخر ميعاد ${q.deadline}'].join(' · ')),
          if (q.detTerms.isNotEmpty) Text('العطلات: ${q.detTerms}', style: const TextStyle(color: DzColors.muted)),
          if (q.noteOut.isNotEmpty) Text(q.noteOut),
          const SizedBox(height: 12),
          if (q.canWithdraw) ...[
            const Text('عرضك اتقبل. لسه تقدر تعتذر في المهلة.'),
            const SizedBox(height: 8),
            OutlinedButton(onPressed: () => Navigator.pop(context, 'withdraw'), child: const Text('اعتذر عن العرض')),
          ] else ...[
            if (q.target != null) ...[
              FilledButton(onPressed: () => Navigator.pop(context, 'accept'), child: Text('موافق على ${egp(q.target)}')),
              const SizedBox(height: 12),
              const Text('أو ابعت سعرك:'),
            ],
            const SizedBox(height: 8),
            TextField(controller: price, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'سعرك (ج.م)')),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              segments: const [ButtonSegment(value: 'للنقلة', label: Text('للنقلة')), ButtonSegment(value: 'للطن', label: Text('للطن'))],
              selected: {basis},
              onSelectionChanged: (s) => setSheet(() => basis = s.first),
            ),
            const SizedBox(height: 8),
            TextField(controller: trucks, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'عدد العربيات اللي تقدر توفّرها')),
            const SizedBox(height: 12),
            FilledButton.tonal(onPressed: () => Navigator.pop(context, 'price'), child: const Text('ابعت سعري')),
            TextButton(onPressed: () => Navigator.pop(context, 'decline'), child: const Text('اعتذر عن الطلب')),
          ],
        ]),
      ),
    ),
  );
  if (action == null || !context.mounted) return;
  final n = int.tryParse(normalizeDigits(trucks.text)) ?? 1;
  switch (action) {
    case 'accept':
      await _run(context, () => portal.replyQuote(q.code, acceptTarget: true, trucks: n), done: 'اتبعت موافقتك');
    case 'price':
      final p = double.tryParse(normalizeDigits(price.text));
      if (p == null || p <= 0) {
        showError(context, 'اكتب سعرك');
        return;
      }
      await _run(context, () => portal.replyQuote(q.code, price: p, basis: basis, trucks: n), done: 'اتبعت سعرك');
    case 'decline':
      final r = await _askReason(context, 'الاعتذار عن الطلب', hint: 'السبب (اختياري)', required: false);
      if (r == null || !context.mounted) return;
      await _run(context, () => portal.replyQuote(q.code, decline: true, note: r), done: 'اتبعت اعتذارك');
    case 'withdraw':
      final r = await _askReason(context, 'الاعتذار عن عرض مقبول');
      if (r == null || !context.mounted) return;
      await _run(context, () => portal.withdrawQuote(q.code, r), done: 'اتبعت اعتذارك لفريق ديزل');
  }
}

class FleetScreen extends StatefulWidget {
  const FleetScreen({super.key, required this.home, required this.reload});

  final PortalHome home;
  final Future<void> Function() reload;

  @override
  State<FleetScreen> createState() => _FleetScreenState();
}

class _FleetScreenState extends State<FleetScreen> {
  final _tq = ListQuery<FleetTruck>();
  final _dq = ListQuery<FleetDriver>();
  static final _tg = <FilterGroup<FleetTruck>>[
    FilterGroup('الموافقة', [FilterOption('معتمدة', (t) => t.approval == 'معتمد'), FilterOption('بتتراجع', (t) => t.approval != 'معتمد' && t.approval != 'مرفوض'), FilterOption('مرفوضة', (t) => t.approval == 'مرفوض')]),
    FilterGroup('الرخص', [FilterOption('سارية', (t) => t.licenseStatus == 'سارية'), FilterOption('محتاجة تجديد', (t) => t.licenseStatus != 'سارية')]),
  ];
  static final _dg = <FilterGroup<FleetDriver>>[
    FilterGroup('الموافقة', [FilterOption('معتمد', (d) => d.approval == 'معتمد'), FilterOption('بيتراجع', (d) => d.approval != 'معتمد' && d.approval != 'مرفوض'), FilterOption('مرفوض', (d) => d.approval == 'مرفوض')]),
  ];

  Color _tone(String approval) => approval == 'معتمد' ? DzColors.success : approval == 'مرفوض' ? DzColors.danger : DzColors.warning;

  @override
  Widget build(BuildContext context) {
    final h = widget.home;
    final canAdd = h.can('fleet') && h.kind == 'supplier';
    final trucks = _tq.apply(h.trucks, searchFields: (t) => [t.code, t.headPlate, t.trailerPlate, t.type, t.status], groups: _tg);
    final drivers = _dq.apply(h.drivers, searchFields: (d) => [d.code, d.name, d.phone], groups: _dg);
    return DefaultTabController(
      length: 2,
      child: Column(children: [
        const TabBar(tabs: [Tab(text: 'العربيات'), Tab(text: 'السواقين')]),
        Expanded(
          child: TabBarView(children: [
            ListView(padding: const EdgeInsets.all(16), children: [
              if (canAdd) FilledButton.icon(onPressed: () => _addTruck(context), icon: const Icon(Icons.add), label: const Text('ضيف عربية')),
              const SizedBox(height: 8),
              SearchFilterBar<FleetTruck>(query: _tq, onChanged: () => setState(() {}), hint: 'دوّر باللوحة أو النوع', total: h.trucks.length, shown: trucks.length, groups: _tg),
              for (final t in trucks)
                Card(
                  child: ListTile(
                    leading: Icon(Icons.local_shipping_outlined, color: _tone(t.approval)),
                    title: Text(t.headPlate + (t.trailerPlate.isNotEmpty ? ' + ${t.trailerPlate}' : '')),
                    subtitle: Text([t.type, t.approval, 'الرخص: ${t.licenseStatus}', if (t.daysLeft != null) 'باقي ${t.daysLeft} يوم', if (t.approvalNote.isNotEmpty) t.approvalNote].where((x) => x.isNotEmpty).join(' · ')),
                    trailing: const Icon(Icons.chevron_left),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                      builder: (_) => Scaffold(
                        appBar: AppBar(title: Text(t.headPlate.isEmpty ? t.code : t.headPlate)),
                        body: TruckDetailScreen(truck: t, home: h),
                      ),
                    )),
                  ),
                ),
            ]),
            ListView(padding: const EdgeInsets.all(16), children: [
              if (canAdd) FilledButton.icon(onPressed: () => _addDriver(context), icon: const Icon(Icons.person_add_alt), label: const Text('ضيف سواق')),
              const SizedBox(height: 8),
              SearchFilterBar<FleetDriver>(query: _dq, onChanged: () => setState(() {}), hint: 'دوّر بالاسم أو الموبايل', total: h.drivers.length, shown: drivers.length, groups: _dg),
              for (final d in drivers)
                Card(
                  child: ListTile(
                    leading: Icon(Icons.badge_outlined, color: _tone(d.approval)),
                    title: Text(d.name),
                    subtitle: Text([d.phone, d.approval, 'الرخصة: ${d.licenseStatus}', if (d.approvalNote.isNotEmpty) d.approvalNote].where((x) => x.isNotEmpty).join(' · ')),
                  ),
                ),
            ]),
          ]),
        ),
      ]),
    );
  }

  Future<void> _addTruck(BuildContext context) async {
    await showAddTruckSheet(context, types: widget.home.truckTypes, add: ServicesScope.of(context).portal.addTruck);
    await widget.reload();
  }

  Future<void> _addDriver(BuildContext context) async {
    final portal = ServicesScope.of(context).portal;
    final name = TextEditingController(), nid = TextEditingController(), phone = TextEditingController(), lic = TextEditingController(), exp = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('سواق جديد', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          TextField(controller: name, decoration: const InputDecoration(labelText: 'الاسم بالكامل')),
          const SizedBox(height: 8),
          TextField(controller: nid, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'الرقم القومي')),
          const SizedBox(height: 8),
          TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'الموبايل')),
          const SizedBox(height: 8),
          TextField(controller: lic, decoration: const InputDecoration(labelText: 'رقم الرخصة')),
          const SizedBox(height: 8),
          TextField(controller: exp, decoration: const InputDecoration(labelText: 'انتهاء الرخصة', hintText: '2027-06-30')),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('ابعت للمراجعة')),
        ]),
      ),
    );
    if (ok != true || !context.mounted) return;
    if (name.text.trim().length < 3 || phone.text.trim().isEmpty) return showError(context, 'اكتب الاسم والموبايل');
    await _run(context, () => portal.addDriver(name: name.text.trim(), nationalId: normalizeDigits(nid.text.trim()), phone: normalizeDigits(phone.text.trim()), licenseNo: lic.text.trim(), licenseExp: exp.text.trim().isEmpty ? null : normalizeDigits(exp.text.trim())), done: 'السواق اتبعت لفريق ديزل يراجعه');
    await widget.reload();
  }
}

// ---------------------------------------------------------------- المستندات

/// Every document this account may see, grouped by trip, truck, driver or
/// "مستنداتي". The server decides what's in the list.
class DocsScreen extends StatefulWidget {
  const DocsScreen({super.key, this.driver = false});

  final bool driver;

  @override
  State<DocsScreen> createState() => _DocsScreenState();
}

class _DocsScreenState extends State<DocsScreen> {
  Future<List<SharedDoc>>? _f;
  final _q = ListQuery<SharedDoc>();

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _f ??= ServicesScope.of(context).portal.docs(driver: widget.driver);
  }

  Future<void> _reload() async {
    final f = ServicesScope.of(context).portal.docs(driver: widget.driver);
    setState(() => _f = f);
    try {
      await f;
    } catch (_) {}
  }

  IconData _icon(String kind) => switch (kind) {
        'ترخيص' => Icons.local_shipping_outlined,
        'رخصة قيادة' => Icons.badge_outlined,
        'بوليصة شحن' => Icons.description_outlined,
        'إثبات تسليم (POD)' => Icons.task_alt,
        'مصروفات طريق' => Icons.receipt_long_outlined,
        'صورة' => Icons.photo_outlined,
        _ => Icons.insert_drive_file_outlined,
      };

  @override
  Widget build(BuildContext context) => FutureBuilder<List<SharedDoc>>(
        future: _f,
        builder: (context, snap) {
          if (snap.hasError) {
            final msg = snap.error is AuthException ? (snap.error as AuthException).messageAr : 'مش قادرين نجيب المستندات';
            return ListView(padding: const EdgeInsets.all(16), children: [Card(child: ListTile(leading: const Icon(Icons.cloud_off), title: Text(msg), trailing: TextButton(onPressed: _reload, child: const Text('جرّب تاني'))))]);
          }
          if (!snap.hasData) return const Center(child: CircularProgressIndicator());
          final all = snap.data!;
          final kinds = {for (final d in all) d.kind}.toList();
          final groups = <FilterGroup<SharedDoc>>[
            FilterGroup('النوع', [for (final k in kinds) FilterOption(k, (d) => d.kind == k)]),
            FilterGroup('تخص', [
              FilterOption('مستنداتي', (d) => d.group == 'مستنداتي'),
              FilterOption('الرحلات', (d) => d.group.startsWith('رحلة')),
              FilterOption('العربيات', (d) => d.group.startsWith('العربية') || d.group.startsWith('المقطورة')),
              FilterOption('السواقين', (d) => d.group.startsWith('السواق')),
            ]),
          ];
          final sorts = <SortOption<SharedDoc>>[
            SortOption('الأحدث', (a, b) => (b.at ?? DateTime(0)).compareTo(a.at ?? DateTime(0))),
            SortOption('حسب المجموعة', (a, b) => a.group.compareTo(b.group)),
          ];
          final shown = _q.apply(all, searchFields: (d) => [d.group, d.kind, d.name, d.note], groups: groups, sorts: sorts);
          String? last;
          return RefreshIndicator(
            onRefresh: _reload,
            child: ListView(padding: const EdgeInsets.all(16), children: [
              SearchFilterBar<SharedDoc>(query: _q, onChanged: () => setState(() {}), hint: 'دوّر برقم الرحلة أو اللوحة أو النوع', total: all.length, shown: shown.length, groups: groups, sorts: sorts),
              if (all.isEmpty) const Card(child: DzEmptyState(icon: Icons.folder_open, title: 'مفيش مستندات لسه', line: 'أول ما يترفع مستند يخصك هيظهر هنا.', compact: true)),
              for (final d in shown) ...[
                if (_q.sortIndex == 1 && d.group != last) Padding(padding: const EdgeInsets.fromLTRB(4, 12, 4, 4), child: Text(last = d.group, style: const TextStyle(fontWeight: FontWeight.w800))),
                Card(
                  child: ListTile(
                    leading: Icon(_icon(d.kind), color: DzColors.blue),
                    title: Text(d.note.isNotEmpty ? '${d.kind} · ${d.note}' : d.kind),
                    subtitle: Text(_q.sortIndex == 1 ? d.name : '${d.group}\n${d.name}'),
                    isThreeLine: _q.sortIndex != 1,
                    trailing: const Icon(Icons.visibility_outlined),
                    onTap: () => _open(d),
                  ),
                ),
              ],
            ]),
          );
        },
      );

  Future<void> _open(SharedDoc d) async {
    final portal = ServicesScope.of(context).portal;
    if (!d.isImage) {
      showError(context, 'ده ملف PDF. افتحه من حسابك على diziel.app من الكمبيوتر أو المتصفح.');
      return;
    }
    try {
      final bytes = await portal.docBytes(d.id, driver: widget.driver);
      if (!mounted) return;
      await Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(d.kind)),
          backgroundColor: Colors.black,
          body: Center(child: InteractiveViewer(maxScale: 6, child: Image.memory(Uint8List.fromList(bytes)))),
        ),
      ));
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    }
  }
}

/// The driver adds a road-expense receipt, a cargo photo or a waybill to his trip.
Future<void> showTripDocUpload(BuildContext context, String trip) async {
  final portal = ServicesScope.of(context).portal;
  final amount = TextEditingController(), note = TextEditingController();
  var kind = tripDocKinds.first;
  final src = await showModalBottomSheet<ImageSource>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) => StatefulBuilder(
      builder: (context, setSheet) => Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('ارفع مستند للرحلة', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          Wrap(spacing: 6, children: [for (final k in tripDocKinds) ChoiceChip(label: Text(k), selected: k == kind, onSelected: (_) => setSheet(() => kind = k))]),
          if (kind == 'مصروفات طريق') ...[
            const SizedBox(height: 8),
            TextField(controller: amount, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'المبلغ (ج.م)')),
          ],
          const SizedBox(height: 8),
          TextField(controller: note, decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)', hintText: 'مثلاً: كارتة، ميزان، صورة بعد التحميل')),
          const SizedBox(height: 12),
          FilledButton.icon(onPressed: () => Navigator.pop(context, ImageSource.camera), icon: const Icon(Icons.photo_camera), label: const Text('صوّر')),
          const SizedBox(height: 8),
          OutlinedButton.icon(onPressed: () => Navigator.pop(context, ImageSource.gallery), icon: const Icon(Icons.photo_library_outlined), label: const Text('اختار من الصور')),
        ]),
      ),
    ),
  );
  if (src == null || !context.mounted) return;
  final shot = await ImagePicker().pickImage(source: src);
  if (shot == null || !context.mounted) return;
  final name = shot.name.contains('.') ? shot.name : '${shot.name}.jpg';
  final a = double.tryParse(normalizeDigits(amount.text));
  final bytes = await shot.readAsBytes();
  await _run(context, () async {
    final mine = sha256.convert(bytes).toString();
    final server = await portal.uploadTripDoc(trip: trip, kind: kind, amount: kind == 'مصروفات طريق' ? a : null, note: note.text.trim(), fileName: name, bytes: bytes);
    if (server != null && server != mine) {
      debugPrint('تحذير: بصمة "$name" مش مطابقة. الجهاز: $mine — السيرفر: $server');
    }
  }, done: 'اترفع، والعميل وصاحب العربية هيشوفوه');
}

// ---------------------------------------------------------------- تحت المراجعة

/// The applicant's documents from the server, each with its status and an
/// upload button (camera or gallery).
class OnboardingDocsView extends StatefulWidget {
  const OnboardingDocsView({super.key});

  @override
  State<OnboardingDocsView> createState() => _OnboardingDocsViewState();
}

class _OnboardingDocsViewState extends State<OnboardingDocsView> {
  Future<Onboarding>? _f;
  int? _busy;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _f ??= ServicesScope.of(context).portal.onboarding();
  }

  void _reload() => setState(() => _f = ServicesScope.of(context).portal.onboarding());

  Color _tone(String s) => s == 'معتمد' ? DzColors.success : s == 'مرفوض' ? DzColors.danger : s == 'مرفوع' ? DzColors.blue : DzColors.warning;

  Future<void> _upload(OnboardingDoc d) async {
    final portal = ServicesScope.of(context).portal;
    final choice = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('صوّر بالكاميرا'), onTap: () => Navigator.pop(context, 'camera')),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('اختار من الصور'), onTap: () => Navigator.pop(context, 'gallery')),
          ListTile(leading: const Icon(Icons.attach_file), title: const Text('اختار ملف (PDF أو Word)'), onTap: () => Navigator.pop(context, 'file')),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    List<int>? bytes;
    late String name;
    if (choice == 'file') {
      final files = await FilePicker.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['pdf', 'docx', 'jpg', 'jpeg', 'png'],
      );
      if (files.isEmpty) return;
      final f = files.first;
      bytes = await f.readAsBytes();
      name = f.name;
    } else {
      // من غير imageQuality ولا maxWidth: المستند بيترفع بالبايت الأصلي.
      final shot = await ImagePicker().pickImage(
        source: choice == 'camera' ? ImageSource.camera : ImageSource.gallery,
      );
      if (shot == null) return;
      bytes = await shot.readAsBytes();
      name = shot.name.contains('.') ? shot.name : '${shot.name}.jpg';
    }
    if (!mounted || bytes == null) return;
    setState(() => _busy = d.id);
    final body = bytes;
    final fileName = name;
    await _run(context, () async {
      final mine = sha256.convert(body).toString();
      final server = await portal.uploadDoc(d.id, fileName, body);
      if (server != null && server != mine) {
        debugPrint('تحذير: بصمة "$fileName" مش مطابقة. الجهاز: $mine — السيرفر: $server');
      }
    }, done: 'اترفع "${d.title}"، وفريق ديزل هيراجعه');
    if (mounted) {
      setState(() => _busy = null);
      _reload();
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Onboarding>(
        future: _f,
        builder: (context, snap) {
          if (snap.hasError) return Card(child: ListTile(leading: const Icon(Icons.cloud_off), title: const Text('مش قادرين نجيب مستنداتك'), trailing: TextButton(onPressed: _reload, child: const Text('جرّب تاني'))));
          if (!snap.hasData) return const Padding(padding: EdgeInsets.all(24), child: LinearProgressIndicator());
          final o = snap.data!;
          return Card(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              ListTile(
                leading: const Icon(Icons.fact_check_outlined),
                title: const Text('مستنداتك', style: TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text(o.status == 'مرفوض' ? 'اترفض الطلب: ${o.reason}' : 'فريق ديزل بيراجع كل ورقة لوحدها. لو ورقة اترفضت، السبب بيظهر هنا وتقدر ترفعها تاني.'),
              ),
              if (o.docs.isEmpty) const ListTile(title: Text('فريق ديزل لسه ما حددش الأوراق المطلوبة. هيوصلك إشعار.')),
              for (final d in o.docs)
                ListTile(
                  leading: Icon(d.status == 'معتمد' ? Icons.verified : Icons.description_outlined, color: _tone(d.status)),
                  title: Text(d.title),
                  subtitle: Text(d.note.isNotEmpty ? '${d.status}: ${d.note}' : d.status, style: TextStyle(color: _tone(d.status))),
                  trailing: d.status == 'معتمد' || o.status != 'بانتظار المراجعة'
                      ? null
                      : _busy == d.id
                          ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2))
                          : TextButton(onPressed: () => _upload(d), child: Text(d.hasFile ? 'ارفع تاني' : 'ارفع')),
                ),
            ]),
          );
        },
      );
}

// ---------------------------------------------------------------- الإشعارات

/// Pulls the account's notifications from the server every minute into the
/// in-app notification center (the bell). Push to the phone comes later.
class ServerNoticesPoller extends StatefulWidget {
  const ServerNoticesPoller({super.key, required this.child, this.every = const Duration(minutes: 1)});

  final Widget child;
  final Duration every;

  @override
  State<ServerNoticesPoller> createState() => _ServerNoticesPollerState();
}

class _ServerNoticesPollerState extends State<ServerNoticesPoller> {
  Timer? _t;
  final _seen = <int>{};

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_t == null) {
      _pull();
      _t = Timer.periodic(widget.every, (_) => _pull());
    }
  }

  Future<void> _pull() async {
    if (!mounted) return;
    final center = NotificationsScope.of(context);
    try {
      final list = await ServicesScope.of(context).portal.notices();
      for (final n in list.reversed) {
        if (!_seen.add(n.id)) continue;
        center.add(AppNotification(title: n.title, body: n.body, kind: _kindOf(n.title), at: n.at, read: n.read));
      }
    } catch (_) {}
  }

  /// Red alert only for real problems; good news (an approval, an offer) never
  /// gets a warning icon.
  NotificationKind _kindOf(String t) {
    bool has(List<String> w) => w.any(t.contains);
    if (has(['تأخير', 'متأخر', 'عطل', 'مشكلة', 'عجز', 'حادث', 'رفض', 'اتقطع', 'طوارئ'])) return NotificationKind.alert;
    if (has(['دفع', 'فاتورة', 'سداد', 'مستحق', 'تحصيل', 'فلوس'])) return NotificationKind.money;
    if (has(['مستند', 'رخصة', 'ورق'])) return NotificationKind.document;
    if (has(['رحلة', 'شاحنة', 'سيارة', 'عربية', 'تتبع', 'تحميل', 'تسليم'])) return NotificationKind.trip;
    return NotificationKind.order;
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

Future<void> showAddTruckSheet(BuildContext context, {required List<String> types, required Future<String> Function({required String headPlate, required String type, String trailerPlate, double? tons, String? headExp, String? trailerExp}) add}) async {
  final head = TextEditingController(), trailer = TextEditingController(), tons = TextEditingController(), exp = TextEditingController();
  String? type = types.isEmpty ? null : types.first;
  final ok = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) => StatefulBuilder(
      builder: (context, setSheet) => Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('عربية جديدة', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          TextField(controller: head, decoration: const InputDecoration(labelText: 'لوحة القاطرة')),
          const SizedBox(height: 8),
          TextField(controller: trailer, decoration: const InputDecoration(labelText: 'لوحة المقطورة (لو فيه)')),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            initialValue: type,
            decoration: const InputDecoration(labelText: 'نوع العربية'),
            items: [for (final t in types) DropdownMenuItem(value: t, child: Text(t))],
            onChanged: (v) => setSheet(() => type = v),
          ),
          const SizedBox(height: 8),
          TextField(controller: tons, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'الحمولة بالطن')),
          const SizedBox(height: 8),
          TextField(controller: exp, decoration: const InputDecoration(labelText: 'انتهاء رخصة القاطرة', hintText: '2027-06-30')),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('ابعت للمراجعة')),
        ]),
      ),
    ),
  );
  if (ok != true || !context.mounted) return;
  if (head.text.trim().isEmpty || type == null) return showError(context, 'اكتب اللوحة واختار النوع');
  await _run(context, () => add(headPlate: head.text.trim(), type: type!, trailerPlate: trailer.text.trim(), tons: double.tryParse(normalizeDigits(tons.text)), headExp: exp.text.trim().isEmpty ? null : normalizeDigits(exp.text.trim())), done: 'العربية اتبعتت لفريق ديزل يراجعها');
}

