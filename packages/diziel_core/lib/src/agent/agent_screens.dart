import '../api/portal_service.dart';
import '../portal/portal_screens.dart';
import 'package:flutter/material.dart';

import '../api/agent_service.dart';
import '../app/services.dart';
import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';
import '../validation/egypt.dart';

/// Agent and owner relationships: invitations in both directions, accept,
/// reject and end. Same screen for both sides; [asAgent] picks the routes.
class AgentLinksScreen extends StatefulWidget {
  const AgentLinksScreen({super.key, required this.asAgent});

  final bool asAgent;

  @override
  State<AgentLinksScreen> createState() => _AgentLinksScreenState();
}

class _AgentLinksScreenState extends State<AgentLinksScreen> {
  Future<List<AgentLink>>? _links;
  bool _busy = false;

  AgentService get _svc => ServicesScope.of(context).agent;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _links ??= _svc.links(asAgent: widget.asAgent);
  }

  void _reload() => setState(() => _links = _svc.links(asAgent: widget.asAgent));

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
      _reload();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _invite() async {
    final ctrl = TextEditingController();
    final hint = widget.asAgent ? 'رقم موبايل المالك المسجّل على ديزل' : 'كود الوكيل أو رقم موبايله';
    final target = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(widget.asAgent ? 'ادعُ مالك' : 'ادعُ وكيل'),
        content: TextField(controller: ctrl, textDirection: TextDirection.ltr, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: hint)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.pop(context, ctrl.text), child: const Text('ابعت الدعوة')),
        ],
      ),
    );
    ctrl.dispose();
    if (target == null || target.trim().isEmpty || !mounted) return;
    await _run(() => _svc.invite(target, asAgent: widget.asAgent));
  }

  Future<void> _end(AgentLink l) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('إنهاء التعامل'),
        content: Text('تنهي التعامل مع ${l.otherName}؟'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('لأ')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('أيوه، أنهي')),
        ],
      ),
    );
    if (yes == true && mounted) await _run(() => _svc.act(l.id, 'end', asAgent: widget.asAgent));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.asAgent ? 'ملّاكي' : 'وكلائي')),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: _busy ? null : _invite,
          icon: const Icon(Icons.person_add_alt_1),
          label: Text(widget.asAgent ? 'ادعُ مالك' : 'ادعُ وكيل'),
        ),
        body: FutureBuilder<List<AgentLink>>(
          future: _links,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) {
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text(snap.error is AuthException ? (snap.error as AuthException).messageAr : 'ما قدرناش نحمّل القايمة.', textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    OutlinedButton(onPressed: _reload, child: const Text('جرّب تاني')),
                  ]),
                ),
              );
            }
            final links = snap.data!;
            if (links.isEmpty) {
              return const Center(
                child: Padding(padding: EdgeInsets.all(24), child: Text('لسه مفيش علاقات. ابعت دعوة وهتظهر هنا.', textAlign: TextAlign.center)),
              );
            }
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                children: [for (final l in links) _LinkCard(link: l, busy: _busy, asAgent: widget.asAgent, onAct: (a) => _run(() => _svc.act(l.id, a, asAgent: widget.asAgent)), onEnd: () => _end(l))],
              ),
            );
          },
        ),
      );
}

class _LinkCard extends StatelessWidget {
  const _LinkCard({required this.link, required this.busy, required this.asAgent, required this.onAct, required this.onEnd});

  final AgentLink link;
  final bool busy;
  final bool asAgent;
  final void Function(String action) onAct;
  final VoidCallback onEnd;

  Color get _tone => switch (link.status) {
        'active' => DzColors.success,
        'pending' => DzColors.warning,
        'rejected' => DzColors.danger,
        _ => DzColors.muted,
      };

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(link.otherName.isEmpty ? '-' : link.otherName, style: Theme.of(context).textTheme.titleMedium)),
              Text(link.statusLabel, style: TextStyle(color: _tone, fontWeight: FontWeight.w800)),
            ]),
            if (link.status == 'pending')
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(link.mine ? 'انت اللي بعت الدعوة. مستنيين رده.' : 'بيدعوك للتعامل معاه.'),
              ),
            if (link.note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(link.note)),
            if (link.canDecide) ...[
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: FilledButton(onPressed: busy ? null : () => onAct('accept'), child: const Text('قبول'))),
                const SizedBox(width: 8),
                Expanded(child: OutlinedButton(onPressed: busy ? null : () => onAct('reject'), child: const Text('رفض'))),
              ]),
            ],
            if (link.canEnd) ...[
              const SizedBox(height: 12),
              OutlinedButton(onPressed: busy ? null : onEnd, child: const Text('إنهاء التعامل')),
            ],
          ]),
        ),
      );
}


/// Price requests on the agent's trucks. He prices on his own trucks, and on a
/// managed truck he prices on the owner's behalf (the owner is told).
class AgentQuotesScreen extends StatefulWidget {
  const AgentQuotesScreen({super.key});

  @override
  State<AgentQuotesScreen> createState() => _AgentQuotesScreenState();
}

class _AgentQuotesScreenState extends State<AgentQuotesScreen> {
  Future<List<SupplierQuote>>? _quotes;

  AgentService get _svc => ServicesScope.of(context).agent;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _quotes ??= _svc.quotes();
  }

  void _reload() => setState(() => _quotes = _svc.quotes());

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('طلبات الأسعار')),
        body: FutureBuilder<List<SupplierQuote>>(
          future: _quotes,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return _ErrorRetry(error: snap.error, onRetry: _reload);
            final quotes = snap.data!;
            if (quotes.isEmpty) {
              return const Center(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('مفيش طلبات أسعار. التسعير بيظهر لوكيل عنده عربيات مسجّلة باسمه أو بيديرها لمالك.', textAlign: TextAlign.center),
                ),
              );
            }
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(padding: const EdgeInsets.all(16), children: [
                for (final q in quotes)
                  Card(
                    child: ListTile(
                      title: Text(q.routeAr),
                      subtitle: Text([
                        if (q.onBehalf && q.partyName.isNotEmpty) 'نيابة عن ${q.partyName}',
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
                              await showQuoteReply(context, q, replier: _svc);
                              _reload();
                            }
                          : null,
                    ),
                  ),
              ]),
            );
          },
        ),
      );
}

/// The agent's fleet: trucks in his own name, and trucks he manages for owners.
class AgentFleetScreen extends StatefulWidget {
  const AgentFleetScreen({super.key});

  @override
  State<AgentFleetScreen> createState() => _AgentFleetScreenState();
}

class _AgentFleetScreenState extends State<AgentFleetScreen> {
  Future<AgentFleet>? _fleet;

  AgentService get _svc => ServicesScope.of(context).agent;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _fleet ??= _svc.fleet();
  }

  void _reload() => setState(() => _fleet = _svc.fleet());

  Future<void> _add() async {
    final types = await ServicesScope.of(context).catalog.truckTypes();
    if (!mounted) return;
    await showAddTruckSheet(context, types: types, add: _svc.addOwnTruck);
    _reload();
  }

  Widget _truck(AgentTruck t) => Card(
        child: ListTile(
          title: Text(t.plate.isEmpty ? t.code : t.plate),
          subtitle: Text([
            if (t.type.isNotEmpty) t.type,
            if (t.ownerName.isNotEmpty) 'المالك ${t.ownerName}',
            t.approval == 'معتمد' ? 'معتمدة' : t.approval,
            if (t.licenseStatus.isNotEmpty && t.licenseStatus != 'سارية') 'الرخصة: ${t.licenseStatus}',
          ].join(' · ')),
        ),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('أسطولي')),
        body: FutureBuilder<AgentFleet>(
          future: _fleet,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return _ErrorRetry(error: snap.error, onRetry: _reload);
            final f = snap.data!;
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(padding: const EdgeInsets.all(16), children: [
                if (f.note.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(f.note)),
                Text('عربياتي', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                if (f.own.isEmpty) const Card(child: ListTile(title: Text('مفيش عربيات باسمك'))) else for (final t in f.own) _truck(t),
                if (f.hasOwnFleet) FilledButton.icon(onPressed: _add, icon: const Icon(Icons.add), label: const Text('ضيف عربية باسمي')),
                const SizedBox(height: 20),
                Text('عربيات بديرها لملّاك', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                if (f.managed.isEmpty) const Card(child: ListTile(title: Text('مفيش عربيات بتديرها لحد الوقتي'))) else for (final t in f.managed) _truck(t),
              ]),
            );
          },
        ),
      );
}

class _ErrorRetry extends StatelessWidget {
  const _ErrorRetry({required this.error, required this.onRetry});

  final Object? error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(error is AuthException ? (error as AuthException).messageAr : 'ما قدرناش نحمّل البيانات.', textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onRetry, child: const Text('جرّب تاني')),
          ]),
        ),
      );
}


/// Trucks between an owner and his agents: assignments (owner gives, agent
/// confirms) and truck proposals (agent proposes, owner registers in his name).
class AgentTrucksScreen extends StatefulWidget {
  const AgentTrucksScreen({super.key, required this.asAgent});

  final bool asAgent;

  @override
  State<AgentTrucksScreen> createState() => _AgentTrucksScreenState();
}

class _AgentTrucksScreenState extends State<AgentTrucksScreen> {
  Future<(List<TruckAssignment>, List<TruckRequest>)>? _data;
  bool _busy = false;

  AgentService get _svc => ServicesScope.of(context).agent;

  Future<(List<TruckAssignment>, List<TruckRequest>)> _load() async =>
      (await _svc.assignments(asAgent: widget.asAgent), await _svc.truckRequests(asAgent: widget.asAgent));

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

  Future<List<AgentLink>> _activeLinks() async => [for (final l in await _svc.links(asAgent: widget.asAgent)) if (l.active) l];

  Future<AgentLink?> _pickLink(String title) async {
    final links = await _activeLinks();
    if (!mounted) return null;
    if (links.isEmpty) {
      showError(context, widget.asAgent ? 'مفيش مالك مربوط بيك. ادعُ مالك واستنى قبوله الأول.' : 'مفيش وكيل مربوط بيك. ادعُ وكيل واستنى قبوله الأول.');
      return null;
    }
    return showModalBottomSheet<AgentLink>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(padding: const EdgeInsets.all(8), child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
          for (final l in links) ListTile(title: Text(l.otherName), onTap: () => Navigator.pop(context, l)),
        ]),
      ),
    );
  }

  Future<void> _propose() async {
    final owner = await _pickLink('اقترح عربية باسم أنهي مالك؟');
    if (owner == null || !mounted) return;
    final types = await ServicesScope.of(context).catalog.truckTypes();
    if (!mounted) return;
    await showAddTruckSheet(context, types: types, add: ({required headPlate, required type, trailerPlate = '', tons, headExp, trailerExp}) async {
      final id = await _svc.proposeTruck(owner.otherCode, headPlate: headPlate, type: type, trailerPlate: trailerPlate, tons: tons, headExp: headExp, trailerExp: trailerExp);
      return '$id';
    });
    _reload();
  }

  Future<void> _assign() async {
    final agent = await _pickLink('عيّن أنهي وكيل؟');
    if (agent == null || !mounted) return;
    final home = await ServicesScope.of(context).portal.home();
    final trucks = home.trucks.where((t) => t.approval == 'معتمد').toList();
    if (!mounted) return;
    if (trucks.isEmpty) return showError(context, 'مفيش عربية معتمدة تعيّن عليها وكيل.');
    final truck = await showModalBottomSheet<FleetTruck>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: ListView(shrinkWrap: true, children: [
          Padding(padding: const EdgeInsets.all(8), child: Text('أنهي عربية تديها لـ ${agent.otherName}؟', style: Theme.of(context).textTheme.titleMedium)),
          for (final t in trucks) ListTile(title: Text(t.headPlate), subtitle: Text(t.type), onTap: () => Navigator.pop(context, t)),
        ]),
      ),
    );
    if (truck == null || !mounted) return;
    await _run(() => _svc.assignAgent(truck.code, agent.otherCode), done: 'اتبعت للوكيل يأكّد');
  }

  Future<void> _reject(TruckRequest r) async {
    final c = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('رفض العربية'),
        content: TextField(controller: c, decoration: const InputDecoration(labelText: 'السبب (اختياري)')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.pop(context, c.text), child: const Text('ارفض')),
        ],
      ),
    );
    c.dispose();
    if (reason != null && mounted) await _run(() => _svc.decideTruckRequest(r.id, 'reject', reason: reason.trim()));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.asAgent ? 'عربيات الملّاك' : 'عربيات ووكلاء')),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: _busy ? null : (widget.asAgent ? _propose : _assign),
          icon: const Icon(Icons.add),
          label: Text(widget.asAgent ? 'اقترح عربية لمالك' : 'عيّن وكيل لعربية'),
        ),
        body: FutureBuilder<(List<TruckAssignment>, List<TruckRequest>)>(
          future: _data,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return _ErrorRetry(error: snap.error, onRetry: _reload);
            final (assigns, requests) = snap.data!;
            final theme = Theme.of(context);
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
                Text(widget.asAgent ? 'عربيات اتعيّنت عليك' : 'عربيات عيّنت عليها وكيل', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                if (assigns.isEmpty) const Card(child: ListTile(title: Text('مفيش تعيينات'))),
                for (final a in assigns)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text(a.plate.isEmpty ? a.truck : a.plate, style: theme.textTheme.titleMedium)),
                          Text(a.statusLabel, style: const TextStyle(fontWeight: FontWeight.w800)),
                        ]),
                        Text([if (a.type.isNotEmpty) a.type, a.otherName].where((x) => x.isNotEmpty).join(' · ')),
                        if (a.canDecide) ...[
                          const SizedBox(height: 12),
                          Row(children: [
                            Expanded(child: FilledButton(onPressed: _busy ? null : () => _run(() => _svc.decideAssignment(a.id, 'accept')), child: const Text('أكّد إدارتها'))),
                            const SizedBox(width: 8),
                            Expanded(child: OutlinedButton(onPressed: _busy ? null : () => _run(() => _svc.decideAssignment(a.id, 'reject')), child: const Text('ارفض'))),
                          ]),
                        ],
                      ]),
                    ),
                  ),
                const SizedBox(height: 20),
                Text(widget.asAgent ? 'عربيات اقترحتها' : 'عربيات اقترحها وكلاؤك', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                if (requests.isEmpty) const Card(child: ListTile(title: Text('مفيش اقتراحات'))),
                for (final r in requests)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text(r.plate, style: theme.textTheme.titleMedium)),
                          Text(r.statusAr, style: const TextStyle(fontWeight: FontWeight.w800)),
                        ]),
                        Text([if (r.type.isNotEmpty) r.type, r.otherName].where((x) => x.isNotEmpty).join(' · ')),
                        if (r.reason.isNotEmpty) Text('السبب: ${r.reason}'),
                        if (r.canDecide) ...[
                          const SizedBox(height: 12),
                          const Text('لو وافقت هتتسجّل العربية باسمك وتستنى اعتماد الإدارة، والوكيل بيتعيّن عليها.', style: TextStyle(fontSize: 12)),
                          const SizedBox(height: 8),
                          Row(children: [
                            Expanded(child: FilledButton(onPressed: _busy ? null : () => _run(() => _svc.decideTruckRequest(r.id, 'accept'), done: 'اتسجّلت باسمك وبتستنى اعتماد الإدارة'), child: const Text('وافق'))),
                            const SizedBox(width: 8),
                            Expanded(child: OutlinedButton(onPressed: _busy ? null : () => _reject(r), child: const Text('ارفض'))),
                          ]),
                        ],
                        if (r.canCancel) ...[
                          const SizedBox(height: 12),
                          OutlinedButton(onPressed: _busy ? null : () => _run(() => _svc.cancelTruckRequest(r.id)), child: const Text('إلغاء الاقتراح')),
                        ],
                      ]),
                    ),
                  ),
              ]),
            );
          },
        ),
      );
}


/// One place for everything between an owner and his agents.
class AgentHubScreen extends StatelessWidget {
  const AgentHubScreen({super.key, required this.asAgent});

  final bool asAgent;

  @override
  Widget build(BuildContext context) {
    void open(Widget page) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
    return Scaffold(
      appBar: AppBar(title: Text(asAgent ? 'ملّاكي' : 'وكلائي')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        _HubTile(icon: Icons.mail_outline, title: 'الدعوات والعلاقات', subtitle: asAgent ? 'ادعُ مالك أو ردّ على دعوة' : 'ادعُ وكيل أو ردّ على دعوة', onTap: () => open(AgentLinksScreen(asAgent: asAgent))),
        _HubTile(icon: Icons.assignment_ind_outlined, title: 'العربيات', subtitle: asAgent ? 'تعيينات الملّاك واقتراح عربية' : 'اقتراحات الوكلاء وتعيين وكيل', onTap: () => open(AgentTrucksScreen(asAgent: asAgent))),
        _HubTile(icon: Icons.swap_horiz, title: 'تغيير الوكيل', subtitle: asAgent ? 'طلبات تغييرك ورد عليها بسبب' : 'اطلب تغيير وكيل عربية بسبب', onTap: () => open(AgentChangesScreen(asAgent: asAgent))),
        _HubTile(icon: Icons.account_balance_wallet_outlined, title: 'حساب العربية الخاص', subtitle: 'الدخل والمصروفات والربح لكل عربية، ديزل ما بتشوفوش', onTap: () => open(CarAccountScreen(asAgent: asAgent))),
        _HubTile(icon: Icons.percent, title: 'نسبة الوكيل على الرحلات', subtitle: asAgent ? 'نسبتك وصافي المالك لكل رحلة' : 'وافق أو ارفض نسبة الوكيل', onTap: () => open(AgentPricesScreen(asAgent: asAgent))),
      ]),
    );
  }
}

class _HubTile extends StatelessWidget {
  const _HubTile({required this.icon, required this.title, required this.subtitle, required this.onTap});

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Card(
        child: ListTile(leading: Icon(icon), title: Text(title), subtitle: Text(subtitle), trailing: const Icon(Icons.chevron_left), onTap: onTap),
      );
}

Future<String?> _askReasonMin(BuildContext context, String title, {int min = 5, String hint = 'السبب'}) async {
  final c = TextEditingController();
  final r = await showDialog<String>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: TextField(controller: c, maxLines: 3, decoration: InputDecoration(labelText: hint, helperText: 'على الأقل $min حروف')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')),
        FilledButton(onPressed: () => Navigator.pop(context, c.text.trim()), child: const Text('تمام')),
      ],
    ),
  );
  c.dispose();
  if (r == null) return null;
  if (r.length < min) {
    if (context.mounted) showError(context, 'اكتب السبب ($min حروف على الأقل).');
    return null;
  }
  return r;
}

/// Changing the agent of a truck needs reasons: the owner gives his, the current agent answers with his, Diziel decides.
class AgentChangesScreen extends StatefulWidget {
  const AgentChangesScreen({super.key, required this.asAgent});

  final bool asAgent;

  @override
  State<AgentChangesScreen> createState() => _AgentChangesScreenState();
}

class _AgentChangesScreenState extends State<AgentChangesScreen> {
  Future<List<AgentChange>>? _data;
  bool _busy = false;

  AgentService get _svc => ServicesScope.of(context).agent;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _data ??= _svc.changes(asAgent: widget.asAgent);
  }

  void _reload() => setState(() => _data = _svc.changes(asAgent: widget.asAgent));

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

  Future<void> _request() async {
    final assigns = [for (final a in await _svc.assignments(asAgent: false)) if (a.status == 'active') a];
    if (!mounted) return;
    if (assigns.isEmpty) return showError(context, 'مفيش عربية ليها وكيل مفعّل تغيّره.');
    final truck = await showModalBottomSheet<TruckAssignment>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: ListView(shrinkWrap: true, children: [
          const Padding(padding: EdgeInsets.all(8), child: Text('أنهي عربية؟')),
          for (final a in assigns) ListTile(title: Text(a.plate.isEmpty ? a.truck : a.plate), subtitle: Text('الوكيل الحالي ${a.otherName}'), onTap: () => Navigator.pop(context, a)),
        ]),
      ),
    );
    if (truck == null || !mounted) return;
    final links = [for (final l in await _svc.links(asAgent: false)) if (l.active && l.otherName != truck.otherName) l];
    if (!mounted) return;
    final choice = await showModalBottomSheet<AgentLink?>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: ListView(shrinkWrap: true, children: [
          const Padding(padding: EdgeInsets.all(8), child: Text('الوكيل الجديد')),
          for (final l in links) ListTile(title: Text(l.otherName), onTap: () => Navigator.pop(context, l)),
          ListTile(title: const Text('من غير وكيل جديد (إنهاء الوكيل الحالي)'), onTap: () => Navigator.pop(context)),
        ]),
      ),
    );
    if (!mounted) return;
    final reason = await _askReasonMin(context, 'سبب التغيير');
    if (reason == null || !mounted) return;
    await _run(() => _svc.requestChange(truck.truck, toAgent: choice?.otherCode ?? '', reason: reason), done: 'الطلب راح للوكيل الحالي ثم الإدارة');
  }

  Future<void> _reply(AgentChange c, String action) async {
    final reason = await _askReasonMin(context, action == 'approve' ? 'سبب الموافقة' : 'سبب الرفض');
    if (reason == null || !mounted) return;
    await _run(() => _svc.replyChange(c.id, action, reason));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('تغيير الوكيل')),
        floatingActionButton: widget.asAgent
            ? null
            : FloatingActionButton.extended(onPressed: _busy ? null : _request, icon: const Icon(Icons.swap_horiz), label: const Text('اطلب تغيير وكيل')),
        body: FutureBuilder<List<AgentChange>>(
          future: _data,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return _ErrorRetry(error: snap.error, onRetry: _reload);
            final list = snap.data!;
            if (list.isEmpty) return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('مفيش طلبات تغيير.', textAlign: TextAlign.center)));
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
                for (final c in list)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text(c.plate.isEmpty ? c.truck : c.plate, style: Theme.of(context).textTheme.titleMedium)),
                          Text(c.statusLabel, style: const TextStyle(fontWeight: FontWeight.w800)),
                        ]),
                        Text('من ${c.fromName.isEmpty ? '-' : c.fromName} إلى ${c.toName.isEmpty ? 'من غير وكيل' : c.toName}${c.ownerName.isEmpty ? '' : ' · المالك ${c.ownerName}'}'),
                        const SizedBox(height: 6),
                        Text('سبب المالك: ${c.reason}'),
                        if (c.agentReason.isNotEmpty) Text('رد الوكيل: ${c.agentReason}'),
                        if (c.adminReason.isNotEmpty) Text('قرار الإدارة: ${c.adminReason}'),
                        if (c.canAgentDecide) ...[
                          const SizedBox(height: 12),
                          Row(children: [
                            Expanded(child: FilledButton(onPressed: _busy ? null : () => _reply(c, 'approve'), child: const Text('موافق'))),
                            const SizedBox(width: 8),
                            Expanded(child: OutlinedButton(onPressed: _busy ? null : () => _reply(c, 'reject'), child: const Text('معترض'))),
                          ]),
                        ],
                        if (c.canCancel) ...[
                          const SizedBox(height: 12),
                          OutlinedButton(onPressed: _busy ? null : () => _run(() => _svc.cancelChange(c.id)), child: const Text('إلغاء الطلب')),
                        ],
                      ]),
                    ),
                  ),
              ]),
            );
          },
        ),
      );
}

String _money(double? v) => v == null ? '-' : '${v == v.roundToDouble() ? v.toInt() : v.toStringAsFixed(2)} ج.م';

/// The agent's percentage per trip, with the agent's amount and the owner's net.
/// The percentage is set by Diziel within a ceiling. The owner can reject it with a reason.
class AgentPricesScreen extends StatefulWidget {
  const AgentPricesScreen({super.key, required this.asAgent});

  final bool asAgent;

  @override
  State<AgentPricesScreen> createState() => _AgentPricesScreenState();
}

class _AgentPricesScreenState extends State<AgentPricesScreen> {
  Future<List<TripMargin>>? _data;
  bool _busy = false;

  AgentService get _svc => ServicesScope.of(context).agent;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _data ??= _svc.margins(asAgent: widget.asAgent);
  }

  void _reload() => setState(() => _data = _svc.margins(asAgent: widget.asAgent));

  Future<void> _decide(TripMargin m, String action) async {
    String reason = '';
    if (action == 'reject') {
      final r = await _askReasonMin(context, 'سبب رفض النسبة', min: 3);
      if (r == null || !mounted) return;
      reason = r;
    }
    setState(() => _busy = true);
    try {
      await _svc.decideMargin(m.operation, action, reason: reason);
      _reload();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('نسبة الوكيل')),
        body: FutureBuilder<List<TripMargin>>(
          future: _data,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return _ErrorRetry(error: snap.error, onRetry: _reload);
            final list = snap.data!;
            if (list.isEmpty) return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('مفيش رحلات على عربيات ليها وكيل.', textAlign: TextAlign.center)));
            return RefreshIndicator(
              onRefresh: () async => _reload(),
              child: ListView(padding: const EdgeInsets.all(16), children: [
                for (final m in list)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text(m.route.isEmpty ? m.operation : m.route, style: Theme.of(context).textTheme.titleMedium)),
                          Text(m.statusLabel, style: const TextStyle(fontWeight: FontWeight.w800)),
                        ]),
                        Text([m.operation, m.date, m.plate, widget.asAgent ? m.ownerName : m.agentName].where((x) => x.isNotEmpty).join(' · ')),
                        const SizedBox(height: 8),
                        Row(children: [const Expanded(child: Text('سعر الرحلة')), Text(_money(m.price))]),
                        Row(children: [Expanded(child: Text('نسبة الوكيل ${m.pct == m.pct.roundToDouble() ? m.pct.toInt() : m.pct}%')), Text(_money(m.agentAmount))]),
                        Row(children: [const Expanded(child: Text('صافي المالك', style: TextStyle(fontWeight: FontWeight.w800))), Text(_money(m.ownerNet), style: const TextStyle(fontWeight: FontWeight.w800))]),
                        if (m.reason.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('سبب الرفض: ${m.reason}')),
                        if (m.canDecide) ...[
                          const SizedBox(height: 12),
                          Row(children: [
                            Expanded(child: FilledButton(onPressed: _busy ? null : () => _decide(m, 'accept'), child: const Text('موافق'))),
                            const SizedBox(width: 8),
                            Expanded(child: OutlinedButton(onPressed: _busy ? null : () => _decide(m, 'reject'), child: const Text('ارفض'))),
                          ]),
                        ],
                      ]),
                    ),
                  ),
              ]),
            );
          },
        ),
      );
}


String _fmt(double v) => v == v.roundToDouble() ? '${v.toInt()}' : v.toStringAsFixed(2);

/// The private account of the truck: income, expenses and profit per truck. It is the owner's or agent's own
/// book: Diziel does not see it and it is not part of Diziel's accounts.
class CarAccountScreen extends StatefulWidget {
  const CarAccountScreen({super.key, required this.asAgent});

  final bool asAgent;

  @override
  State<CarAccountScreen> createState() => _CarAccountScreenState();
}

class _CarAccountScreenState extends State<CarAccountScreen> {
  Future<(CarAccount, List<CarEntry>)>? _data;
  bool _busy = false;

  AgentService get _svc => ServicesScope.of(context).agent;

  Future<(CarAccount, List<CarEntry>)> _load() async => (await _svc.carAccount(asAgent: widget.asAgent), await _svc.carEntries(asAgent: widget.asAgent));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _data ??= _load();
  }

  void _reload() => setState(() => _data = _load());

  Future<void> _add(CarAccount acc) async {
    if (acc.trucks.isEmpty) return showError(context, 'مفيش عربيات على حسابك.');
    final amount = TextEditingController(), note = TextEditingController();
    var truck = acc.trucks.first.truck;
    var kind = 'expense';
    String? category;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheet) {
          final cats = kind == 'expense' ? acc.expenseCategories : acc.incomeCategories;
          category = cats.contains(category) ? category : (cats.isEmpty ? null : cats.first);
          return Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('قيد جديد', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 8),
              SegmentedButton<String>(
                segments: const [ButtonSegment(value: 'expense', label: Text('مصروف')), ButtonSegment(value: 'income', label: Text('إيراد'))],
                selected: {kind},
                onSelectionChanged: (s) => setSheet(() => kind = s.first),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: truck,
                decoration: const InputDecoration(labelText: 'العربية'),
                items: [for (final t in acc.trucks) DropdownMenuItem(value: t.truck, child: Text(t.plate.isEmpty ? t.truck : t.plate))],
                onChanged: (v) => setSheet(() => truck = v ?? truck),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                key: ValueKey(kind),
                initialValue: category,
                decoration: const InputDecoration(labelText: 'البند'),
                items: [for (final c in cats) DropdownMenuItem(value: c, child: Text(c))],
                onChanged: (v) => setSheet(() => category = v),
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
    if (a == null || a <= 0 || category == null) return showError(context, 'اكتب المبلغ واختار البند.');
    await _run(() => _svc.addCarEntry(asAgent: widget.asAgent, truck: truck, kind: kind, category: category!, amount: a, note: n), done: 'اتسجّل');
  }

  Future<void> _void(CarEntry e) async {
    final reason = await _askReasonMin(context, 'سبب إلغاء القيد', min: 3);
    if (reason == null || !mounted) return;
    await _run(() => _svc.voidCarEntry(e.id, reason, asAgent: widget.asAgent));
  }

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

  @override
  Widget build(BuildContext context) => FutureBuilder<(CarAccount, List<CarEntry>)>(
        future: _data,
        builder: (context, snap) {
          final acc = snap.data?.$1;
          return Scaffold(
            appBar: AppBar(title: const Text('حساب العربية الخاص')),
            floatingActionButton: acc == null ? null : FloatingActionButton.extended(onPressed: _busy ? null : () => _add(acc), icon: const Icon(Icons.add), label: const Text('قيد جديد')),
            body: Builder(builder: (context) {
              if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
              if (snap.hasError) return _ErrorRetry(error: snap.error, onRetry: _reload);
              final (a, entries) = snap.data!;
              final theme = Theme.of(context);
              return RefreshIndicator(
                onRefresh: () async => _reload(),
                child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
                  if (a.note.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(a.note, style: theme.textTheme.bodySmall)),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('الإجمالي', style: theme.textTheme.titleMedium),
                        const SizedBox(height: 8),
                        Row(children: [const Expanded(child: Text('الدخل')), Text('${_fmt(a.income)} ج.م')]),
                        Row(children: [const Expanded(child: Text('المصروفات')), Text('${_fmt(a.expenses)} ج.م')]),
                        const Divider(height: 20),
                        Row(children: [const Expanded(child: Text('الربح', style: TextStyle(fontWeight: FontWeight.w800))), Text('${_fmt(a.profit)} ج.م', style: TextStyle(fontWeight: FontWeight.w800, color: a.profit < 0 ? DzColors.danger : null))]),
                      ]),
                    ),
                  ),
                  if (a.trucks.isEmpty) const Card(child: ListTile(title: Text('مفيش عربيات على حسابك لسه'))),
                  for (final t in a.trucks)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(t.plate.isEmpty ? t.truck : t.plate, style: theme.textTheme.titleMedium),
                          if (t.type.isNotEmpty) Text(t.type),
                          const SizedBox(height: 8),
                          Row(children: [Expanded(child: Text('من رحلات ديزل (${t.diziTrips})')), Text('${_fmt(t.fromDiziel)} ج.م')]),
                          if (t.external > 0) Row(children: [const Expanded(child: Text('رحلات خارجية')), Text('${_fmt(t.external)} ج.م')]),
                          if (t.manual > 0) Row(children: [const Expanded(child: Text('إيرادات مسجّلة')), Text('${_fmt(t.manual)} ج.م')]),
                          for (final e in t.byCategory.entries) Row(children: [Expanded(child: Text('مصروف: ${e.key}')), Text('${_fmt(e.value)} ج.م')]),
                          const Divider(height: 20),
                          Row(children: [const Expanded(child: Text('الربح', style: TextStyle(fontWeight: FontWeight.w800))), Text('${_fmt(t.profit)} ج.م', style: TextStyle(fontWeight: FontWeight.w800, color: t.profit < 0 ? DzColors.danger : null))]),
                          if (t.profitPerTrip != null) Text('متوسط الربح للرحلة ${_fmt(t.profitPerTrip!)} ج.م', style: theme.textTheme.bodySmall),
                        ]),
                      ),
                    ),
                  const SizedBox(height: 12),
                  Text('القيود المسجّلة', style: theme.textTheme.titleMedium),
                  const SizedBox(height: 8),
                  if (entries.isEmpty) const Card(child: ListTile(title: Text('مفيش قيود مسجّلة'))),
                  for (final e in entries)
                    Card(
                      child: ListTile(
                        leading: Icon(e.isExpense ? Icons.arrow_upward : Icons.arrow_downward, color: e.isExpense ? DzColors.danger : DzColors.success),
                        title: Text('${e.category} · ${_fmt(e.amount)} ج.م'),
                        subtitle: Text([e.date, e.truck, if (e.note.isNotEmpty) e.note].join(' · ')),
                        trailing: e.canVoid ? IconButton(icon: const Icon(Icons.delete_outline), tooltip: 'إلغاء القيد', onPressed: _busy ? null : () => _void(e)) : null,
                      ),
                    ),
                ]),
              );
            }),
          );
        },
      );
}
