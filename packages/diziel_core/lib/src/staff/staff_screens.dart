import 'package:flutter/material.dart';

import '../app/splash.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import '../api/api_client.dart';
import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';
import '../widgets/shell.dart';
import 'staff_api.dart';

/// Diziel staff app: sales (مندوب), operations, accounts and admin, all on the
/// server's own roles and permissions (`/api/meta`). Screens are built from the
/// server's entity definitions, so a role sees only what the server allows.
class StaffApp extends StatefulWidget {
  const StaffApp({super.key, required this.api});

  final StaffApi api;

  @override
  State<StaffApp> createState() => _StaffAppState();
}

class StaffScope extends InheritedWidget {
  const StaffScope({super.key, required this.api, required this.session, required this.signOut, required super.child});

  final StaffApi api;
  final StaffSession session;
  final Future<void> Function() signOut;

  static StaffScope of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<StaffScope>()!;

  @override
  bool updateShouldNotify(StaffScope old) => session != old.session;
}

String _err(Object e) => e is AuthException ? e.messageAr : 'حصلت مشكلة. جرّب تاني';

/// Holds the session above the navigator, so every pushed screen sees [StaffScope].
class _StaffAppState extends State<StaffApp> {
  final _nav = GlobalKey<NavigatorState>();
  StaffSession? _session;
  bool? _consent;
  bool _loading = true;

  StaffApi get api => widget.api;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final consent = await api.geo.consent();
    StaffSession? s;
    if (await api.api.session != null) {
      try {
        s = await api.me();
      } catch (_) {}
    }
    if (mounted) {
      setState(() {
        _session = s;
        _consent = consent;
        _loading = false;
      });
    }
  }

  Future<void> _signOut() async {
    await api.logout();
    _nav.currentState?.popUntil((r) => r.isFirst);
    if (mounted) setState(() => _session = null);
  }

  Widget _home() {
    if (_loading) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    if (_session == null) return StaffLoginScreen(api: api, onSignedIn: (s) => setState(() => _session = s));
    if (_consent == null) {
      return GeoConsentScreen(onAnswer: (yes) async {
        await api.geo.setConsent(yes);
        setState(() => _consent = yes);
      });
    }
    return const StaffHomeScreen();
  }

  @override
  Widget build(BuildContext context) {
    final s = _session;
    return MaterialApp(
      navigatorKey: _nav,
      title: 'ديزل للأعمال',
      debugShowCheckedModeBanner: false,
      locale: const Locale('ar', 'EG'),
      supportedLocales: const [Locale('ar', 'EG')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      theme: DzTheme.dark(),
      builder: (context, child) => s == null ? child! : StaffScope(api: api, session: s, signOut: _signOut, child: child!),
      home: DzSplashGate(child: KeyedSubtree(key: ValueKey('${s?.username}|$_consent|$_loading'), child: _home())),
    );
  }
}

/// Username and password, then (when the server asks) a 6-digit code.
class StaffLoginScreen extends StatefulWidget {
  const StaffLoginScreen({super.key, required this.api, required this.onSignedIn});
  final StaffApi api;
  final ValueChanged<StaffSession> onSignedIn;

  @override
  State<StaffLoginScreen> createState() => _StaffLoginScreenState();
}

class _StaffLoginScreenState extends State<StaffLoginScreen> {
  final _user = TextEditingController();
  final _pass = TextEditingController();
  final _code = TextEditingController();
  bool _busy = false;
  bool _hide = true;
  bool _remember = true;
  StaffNeedsCode? _needs;
  String? _error;

  Future<void> _go() async {
    if (_user.text.trim().isEmpty || _pass.text.isEmpty) {
      setState(() => _error = 'اكتب اسم المستخدم وكلمة السر');
      return;
    }
    if (_needs != null && _code.text.trim().length != 6) {
      setState(() => _error = 'اكتب الكود 6 أرقام كامل');
      return;
    }
    setState(() => (_busy = true, _error = null));
    try {
      final s = await widget.api.login(_user.text, _pass.text, otp: _needs == null ? null : _code.text.trim(), remember: _remember);
      if (s.mustChange) {
        setState(() => _error = 'لازم تغيّر كلمة السر الأول من النظام الداخلي على الكمبيوتر');
        await widget.api.logout();
        return;
      }
      widget.onSignedIn(s);
    } on StaffNeedsCode catch (e) {
      setState(() => _needs = e);
    } catch (e) {
      setState(() => _error = _err(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(24, 72, 24, 24), children: [
          Text('ديزل', textAlign: TextAlign.center, style: t.headlineLarge?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text('للأعمال: الموظفين والمناديب', textAlign: TextAlign.center, style: t.titleMedium),
          const SizedBox(height: 32),
          TextField(
            controller: _user,
            enabled: _needs == null,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(labelText: 'اسم المستخدم'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _pass,
            enabled: _needs == null,
            obscureText: _hide,
            decoration: InputDecoration(
              labelText: 'كلمة السر',
              suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility : Icons.visibility_off), onPressed: () => setState(() => _hide = !_hide)),
            ),
          ),
          if (_needs != null) ...[
            const SizedBox(height: 16),
            Text(_needs!.totp ? 'افتح تطبيق الأكواد واكتب الكود الحالي (أو كود احتياطي).' : _needs!.messageAr),
            const SizedBox(height: 8),
            TextField(
              controller: _code,
              autofocus: true,
              keyboardType: TextInputType.number,
              textDirection: TextDirection.ltr,
              maxLength: 6,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'الكود'),
            ),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              value: _remember,
              onChanged: (v) => setState(() => _remember = v ?? false),
              title: const Text('افتكر الجهاز ده'),
            ),
          ],
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: const TextStyle(color: DzColors.danger))),
          const SizedBox(height: 20),
          FilledButton(onPressed: _busy ? null : _go, child: Text(_busy ? 'لحظة…' : (_needs == null ? 'دخول' : 'تأكيد الدخول'))),
          if (_needs != null)
            TextButton(
              onPressed: _busy
                  ? null
                  : () => setState(() {
                        _needs = null;
                        _code.clear();
                        _error = null;
                      }),
              child: const Text('رجوع وتعديل البيانات'),
            ),
          const SizedBox(height: 16),
          Text('حسابات الموظفين بيعملها الأدمن من النظام الداخلي. نسيت كلمة السر؟ كلّم الأدمن.', textAlign: TextAlign.center, style: t.bodySmall),
        ]),
      ),
    );
  }
}

/// Asked once: the position is attached to each action while the app is in use.
class GeoConsentScreen extends StatelessWidget {
  const GeoConsentScreen({super.key, required this.onAnswer});
  final ValueChanged<bool> onAnswer;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('الموقع مع الشغل')),
        body: ListView(padding: const EdgeInsets.all(24), children: const [
          Icon(Icons.location_on_outlined, size: 56),
          SizedBox(height: 16),
          Text('كل إجراء بتعمله في التطبيق (إضافة، تعديل، تسجيل تواصل) بيتسجّل معاه مكانك ووقته.', style: TextStyle(fontSize: 16)),
          SizedBox(height: 12),
          Text('• بيتسجّل والتطبيق مفتوح وإنت بتعمل الإجراء بس، مش في الخلفية.'),
          Text('• المكان بيشوفه الأدمن والمدير المباشر بس.'),
          Text('• لو رفضت، الإجراءات هتتسجّل عليها «من غير موقع».'),
        ]),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              Expanded(child: OutlinedButton(onPressed: () => onAnswer(false), child: const Text('مش موافق'))),
              const SizedBox(width: 12),
              Expanded(child: FilledButton(onPressed: () => onAnswer(true), child: const Text('موافق'))),
            ]),
          ),
        ),
      );
}

/// Home by role. Sales: my leads and clients and my tasks. Operations: requests
/// and operations. Accounts: accounts. Admin: everything the server lists.
class StaffHomeScreen extends StatefulWidget {
  const StaffHomeScreen({super.key});

  @override
  State<StaffHomeScreen> createState() => _StaffHomeScreenState();
}

class _StaffHomeScreenState extends State<StaffHomeScreen> {
  List<String> _homeEntities(StaffSession s) {
    final want = s.isSales
        ? const ['leads', 'parties', 'interactions', 'offers']
        : s.isOps
            ? const ['offers', 'operations', 'trucks', 'drivers']
            : s.isAccounts
                ? const ['ledger', 'parties', 'expenses', 'operations']
                : const ['leads', 'offers', 'operations', 'parties', 'ledger'];
    return [for (final k in want) if (s.entities.containsKey(k)) k];
  }

  @override
  Widget build(BuildContext context) {
    final scope = StaffScope.of(context);
    final s = scope.session;
    final pages = [
      _RoleHome(entities: _homeEntities(s)),
      const _MyTasks(),
      // Every section the server gives this account: the system flag only marks
      // internal tables, and filtering on it emptied the tab for some accounts.
      _AllSections(entities: [for (final e in s.entities.values) e.key]),
      const _Account(),
    ];
    return DzShell(
      title: 'ديزل',
      badge: s.roleName,
      badgeColor: DzRoleColors.staff,
      subtitle: s.name,
      tabs: [
        ShellTab(label: 'الرئيسية', icon: Icons.home_outlined, selectedIcon: Icons.home, builder: (_) => pages[0]),
        ShellTab(label: 'مهامي', icon: Icons.task_alt_outlined, selectedIcon: Icons.task_alt, builder: (_) => pages[1]),
        ShellTab(label: 'الأقسام', icon: Icons.grid_view_outlined, selectedIcon: Icons.grid_view, builder: (_) => pages[2]),
        ShellTab(label: 'حسابي', icon: Icons.person_outline, selectedIcon: Icons.person, builder: (_) => pages[3]),
      ],
      drawerEntries: [
        DrawerEntry(label: 'حسابي', icon: Icons.person_outline, onTap: (c) => pushPage(c, 'حسابي', const _Account())),
        DrawerEntry(label: 'خروج', icon: Icons.logout, danger: true, onTap: (c) => scope.signOut()),
      ],
      drawerFooter: Text('ديزل للأعمال · ${s.roleName}', style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted)),
    );
  }
}

class _RoleHome extends StatelessWidget {
  const _RoleHome({required this.entities});
  final List<String> entities;

  @override
  Widget build(BuildContext context) {
    final s = StaffScope.of(context).session;
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('أهلاً ${s.name}', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
      Text(s.roleName, style: const TextStyle(color: DzColors.muted)),
      const SizedBox(height: 16),
      for (final k in entities) _EntityCard(entity: s.entities[k]!),
      if (entities.isEmpty) const Card(child: DzEmptyState(icon: Icons.folder_off_outlined, title: 'مفيش أقسام متاحة لدورك', compact: true)),
    ]);
  }
}

/// A section card with a per-stage count, opening the list.
class _EntityCard extends StatefulWidget {
  const _EntityCard({required this.entity});
  final StaffEntity entity;

  @override
  State<_EntityCard> createState() => _EntityCardState();
}

class _EntityCardState extends State<_EntityCard> {
  Future<List<Map<String, dynamic>>>? _rows;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _rows ??= StaffScope.of(context).api.list(widget.entity.key);
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.entity;
    final bf = e.badgeField;
    return Card(
      child: InkWell(
        onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EntityListScreen(entity: e))),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: FutureBuilder<List<Map<String, dynamic>>>(
            future: _rows,
            builder: (context, snap) {
              final rows = snap.data;
              final counts = <String, int>{};
              if (rows != null && bf != null) {
                for (final r in rows) {
                  final v = '${r[bf.key] ?? ''}';
                  if (v.isNotEmpty) counts[v] = (counts[v] ?? 0) + 1;
                }
              }
              return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(e.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16))),
                  Text(snap.hasError ? '—' : (rows == null ? '…' : '${rows.length}'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 20)),
                ]),
                if (counts.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    for (final c in counts.entries) _Badge(text: '${c.key} ${c.value}', color: _hex(e.badges[c.key])),
                  ]),
                ],
                if (snap.hasError) Text(_err(snap.error!), style: const TextStyle(color: DzColors.danger)),
              ]);
            },
          ),
        ),
      ),
    );
  }
}

Color _hex(String? s) {
  if (s == null || !s.startsWith('#') || s.length != 7) return DzColors.surface;
  return Color(int.parse('FF${s.substring(1)}', radix: 16));
}

class _Badge extends StatelessWidget {
  const _Badge({required this.text, required this.color});
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        // Token badge: translucent fill + thin border + text in the status colour
        // (a solid pastel block reads as "disabled" on the dark base).
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: color.withValues(alpha: 0.55)),
        ),
        child: Text(text, style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 12)),
      );
}

class _AllSections extends StatelessWidget {
  const _AllSections({required this.entities});
  final List<String> entities;

  @override
  Widget build(BuildContext context) {
    final s = StaffScope.of(context).session;
    return ListView(children: [
      for (final k in entities)
        ListTile(
          leading: const Icon(Icons.folder_outlined),
          title: Text(s.entities[k]!.title),
          trailing: const Icon(Icons.chevron_left),
          onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EntityListScreen(entity: s.entities[k]!))),
        ),
    ]);
  }
}

class _MyTasks extends StatefulWidget {
  const _MyTasks();

  @override
  State<_MyTasks> createState() => _MyTasksState();
}

class _MyTasksState extends State<_MyTasks> {
  Future<List<Map<String, dynamic>>>? _tasks;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _tasks ??= StaffScope.of(context).api.myTasks();
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
        onRefresh: () async => setState(() => _tasks = StaffScope.of(context).api.myTasks()),
        child: FutureBuilder<List<Map<String, dynamic>>>(
          future: _tasks,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return ListView(children: [ListTile(leading: const Icon(Icons.cloud_off), title: Text(_err(snap.error!)))]);
            final rows = snap.data!;
            if (rows.isEmpty) return ListView(children: const [DzEmptyState(icon: Icons.task_alt, title: 'مفيش مهام عليك', line: 'أول ما يتسندلك شغل هيظهر هنا.')]);
            return ListView(children: [
              for (final a in rows)
                ListTile(
                  leading: Icon(a['done'] == true || a['done'] == 1 ? Icons.check_circle : Icons.radio_button_unchecked),
                  title: Text('${a['title'] ?? a['subject'] ?? a['type'] ?? 'مهمة'}'),
                  subtitle: Text([a['due_at'], a['ref'] ?? a['lead'] ?? a['party']].where((x) => x != null && '$x'.isNotEmpty).join(' · ')),
                ),
            ]);
          },
        ),
      );
}

class _Account extends StatelessWidget {
  const _Account();

  @override
  Widget build(BuildContext context) {
    final scope = StaffScope.of(context);
    final s = scope.session;
    return ListView(padding: const EdgeInsets.all(16), children: [
      ListTile(leading: const Icon(Icons.person), title: Text(s.name), subtitle: Text('${s.roleName} · ${s.username}')),
      ListTile(
        leading: const Icon(Icons.location_on_outlined),
        title: const Text('الموقع مع الإجراءات'),
        subtitle: FutureBuilder<bool?>(
          future: scope.api.geo.consent(),
          builder: (context, snap) => Text(snap.data == true ? 'موافق' : 'مش موافق'),
        ),
      ),
      const SizedBox(height: 24),
      OutlinedButton.icon(onPressed: scope.signOut, icon: const Icon(Icons.logout), label: const Text('خروج')),
    ]);
  }
}

/// Rows of one entity with search and stage filter.
class EntityListScreen extends StatefulWidget {
  const EntityListScreen({super.key, required this.entity});
  final StaffEntity entity;

  @override
  State<EntityListScreen> createState() => _EntityListScreenState();
}

class _EntityListScreenState extends State<EntityListScreen> {
  Future<List<Map<String, dynamic>>>? _rows;
  String _q = '';
  String? _stage;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _rows ??= StaffScope.of(context).api.list(widget.entity.key);
  }

  Future<void> _reload() async {
    setState(() => _rows = StaffScope.of(context).api.list(widget.entity.key));
    await _rows;
  }

  List<String> _subtitle(Map row) {
    final out = <String>[];
    for (final f in widget.entity.fields) {
      if (out.length >= 3) break;
      if (const {'name', 'title', 'id', 'notes'}.contains(f.key) || f.type == 'textarea') continue;
      final v = row[f.key];
      if (v == null || '$v'.trim().isEmpty || f == widget.entity.badgeField) continue;
      out.add(_show(f, v));
    }
    return out;
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.entity;
    final bf = e.badgeField;
    return Scaffold(
      appBar: AppBar(title: Text(e.title)),
      floatingActionButton: e.canCreate
          ? FloatingActionButton.extended(
              onPressed: () async {
                final ok = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => EntityFormScreen(entity: e)));
                if (ok == true) await _reload();
              },
              icon: const Icon(Icons.add),
              label: const Text('جديد'),
            )
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: TextField(
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'بحث بالاسم أو الكود أو الرقم'),
            onChanged: (v) => setState(() => _q = v.trim()),
          ),
        ),
        // Wrap بدل السطر الأفقي: الشارات كلها تبان كاملة على 390px من غير قطع.
        if (bf != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 4),
            child: Wrap(spacing: 2, runSpacing: 2, children: [
              Padding(padding: const EdgeInsets.all(4), child: ChoiceChip(label: const Text('الكل'), selected: _stage == null, onSelected: (_) => setState(() => _stage = null))),
              for (final o in bf.options)
                Padding(padding: const EdgeInsets.all(4), child: ChoiceChip(label: Text(o), selected: _stage == o, onSelected: (_) => setState(() => _stage = o))),
            ]),
          ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _reload,
            child: FutureBuilder<List<Map<String, dynamic>>>(
              future: _rows,
              builder: (context, snap) {
                if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
                if (snap.hasError) {
                  return ListView(children: [
                    ListTile(leading: const Icon(Icons.cloud_off), title: Text(_err(snap.error!)), trailing: TextButton(onPressed: _reload, child: const Text('جرّب تاني'))),
                  ]);
                }
                var rows = snap.data!;
                if (_stage != null && bf != null) rows = [for (final r in rows) if ('${r[bf.key]}' == _stage) r];
                if (_q.isNotEmpty) rows = [for (final r in rows) if (r.values.any((v) => '$v'.contains(_q))) r];
                if (rows.isEmpty) return ListView(children: const [DzEmptyState(icon: Icons.search_off, title: 'مفيش نتايج', line: 'جرّب كلمة تانية أو شيل الفلتر.')]);
                return ListView.separated(
                  itemCount: rows.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, i) {
                    final r = rows[i];
                    final stage = bf == null ? null : '${r[bf.key] ?? ''}';
                    return ListTile(
                      title: Text(e.rowTitle(r), style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text(_subtitle(r).join(' · '), maxLines: 2, overflow: TextOverflow.ellipsis),
                      trailing: stage == null || stage.isEmpty ? null : _Badge(text: stage, color: _hex(e.badges[stage])),
                      onTap: () async {
                        final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => EntityDetailScreen(entity: e, row: r)));
                        if (changed == true) await _reload();
                      },
                    );
                  },
                );
              },
            ),
          ),
        ),
      ]),
    );
  }
}

String _show(StaffField f, Object? v) {
  if (v == null) return '';
  if (f.type == 'money') {
    final n = num.tryParse('$v');
    if (n != null) return '${n == n.roundToDouble() ? n.toInt() : n.toStringAsFixed(2)} ${f.currency ?? 'ج.م'}';
  }
  if (f.type == 'pct') return '$v٪';
  if (f.type == 'date' && '$v'.length >= 10) return '$v'.substring(0, 10);
  return '$v';
}

/// All fields of one row, grouped; edit when the server allows it.
class EntityDetailScreen extends StatelessWidget {
  const EntityDetailScreen({super.key, required this.entity, required this.row});
  final StaffEntity entity;
  final Map<String, dynamic> row;

  @override
  Widget build(BuildContext context) {
    final e = entity;
    final main = [for (final f in e.fields) if (!e.hiddenGroups.contains(f.group) && row[f.key] != null && '${row[f.key]}'.isNotEmpty) f];
    final more = [for (final f in e.fields) if (e.hiddenGroups.contains(f.group) && row[f.key] != null && '${row[f.key]}'.isNotEmpty) f];
    final interactions = StaffScope.of(context).session.entities['interactions'];
    final refField = interactions?.fields.where((f) => f.ref == e.key).firstOrNull;
    return Scaffold(
      appBar: AppBar(title: Text(e.rowTitle(row))),
      body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
        for (final f in main) _FieldTile(field: f, value: row[f.key]),
        if (more.isNotEmpty)
          ExpansionTile(title: Text(e.groups.values.firstOrNull ?? 'بيانات إضافية'), children: [for (final f in more) _FieldTile(field: f, value: row[f.key])]),
        if (interactions != null && interactions.canCreate && refField != null)
          Padding(
            padding: const EdgeInsets.all(16),
            child: OutlinedButton.icon(
              icon: const Icon(Icons.call_outlined),
              label: const Text('سجّل تواصل'),
              onPressed: () => Navigator.of(context).push<bool>(MaterialPageRoute(
                builder: (_) => EntityFormScreen(entity: interactions, initial: {refField.key: row['code'] ?? row['id']}),
              )),
            ),
          ),
      ]),
      floatingActionButton: e.canUpdate && row['code'] != null
          ? FloatingActionButton.extended(
              onPressed: () async {
                final ok = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => EntityFormScreen(entity: e, row: row)));
                if (ok == true && context.mounted) Navigator.of(context).pop(true);
              },
              icon: const Icon(Icons.edit_outlined),
              label: const Text('تعديل'),
            )
          : null,
    );
  }
}

class _FieldTile extends StatelessWidget {
  const _FieldTile({required this.field, required this.value});
  final StaffField field;
  final Object? value;

  @override
  Widget build(BuildContext context) {
    final ltr = field.type != 'text' && field.type != 'textarea' && field.type != 'select' || field.key.contains('phone') || field.key == 'code';
    return ListTile(
      dense: true,
      title: Text(field.label, style: const TextStyle(color: DzColors.muted, fontSize: 13)),
      subtitle: SelectableText(_show(field, value), textDirection: ltr ? TextDirection.ltr : null, textAlign: TextAlign.start, style: const TextStyle(fontSize: 16, color: Colors.black)),
    );
  }
}

/// Form generated from the server's field list; sends only what changed.
class EntityFormScreen extends StatefulWidget {
  const EntityFormScreen({super.key, required this.entity, this.row, this.initial});
  final StaffEntity entity;
  final Map<String, dynamic>? row;
  final Map<String, dynamic>? initial;

  @override
  State<EntityFormScreen> createState() => _EntityFormScreenState();
}

class _EntityFormScreenState extends State<EntityFormScreen> {
  final _form = GlobalKey<FormState>();
  late final Map<String, dynamic> _values = {...?widget.row, ...?widget.initial};
  final Map<String, Future<List<Map<String, dynamic>>>> _refs = {};
  bool _busy = false;

  bool get _editing => widget.row != null;

  List<StaffField> get _fields => [
        for (final f in widget.entity.fields)
          if (f.inForm && (!_editing || f.editable)) f,
      ];

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    _form.currentState!.save();
    final body = <String, dynamic>{};
    for (final f in _fields) {
      final v = _values[f.key];
      if (_editing && '${widget.row![f.key] ?? ''}' == '${v ?? ''}') continue;
      body[f.key] = v;
    }
    if (_editing && body.isEmpty) {
      Navigator.of(context).pop(false);
      return;
    }
    setState(() => _busy = true);
    final api = StaffScope.of(context).api;
    try {
      if (_editing) {
        await api.update(widget.entity.key, '${widget.row!['code']}', body);
      } else {
        await api.create(widget.entity.key, body);
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_err(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _input(StaffField f) {
    final label = '${f.label}${f.required ? ' *' : ''}';
    String? req(Object? v) => f.required && (v == null || '$v'.trim().isEmpty) ? 'مطلوب' : null;
    if (f.options.isNotEmpty) {
      final cur = _values[f.key] == null ? null : '${_values[f.key]}';
      return DropdownButtonFormField<String>(
        initialValue: f.options.contains(cur) ? cur : null,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        items: [for (final o in f.options) DropdownMenuItem(value: o, child: Text(o))],
        onChanged: (v) => _values[f.key] = v,
        validator: req,
      );
    }
    if (f.ref != null) {
      final s = StaffScope.of(context);
      if (!s.session.entities.containsKey(f.ref)) return _text(f, label, req);
      final rows = _refs[f.ref!] ??= s.api.list(f.ref!);
      return FutureBuilder<List<Map<String, dynamic>>>(
        future: rows,
        builder: (context, snap) {
          final list = snap.data ?? const [];
          final cur = _values[f.key] == null ? null : '${_values[f.key]}';
          final items = [
            for (final r in list)
              if (r['code'] != null) DropdownMenuItem(value: '${r['code']}', child: Text('${r['name'] ?? r['code']}', overflow: TextOverflow.ellipsis)),
          ];
          return DropdownButtonFormField<String>(
            initialValue: items.any((i) => i.value == cur) ? cur : null,
            isExpanded: true,
            decoration: InputDecoration(labelText: label, helperText: snap.connectionState != ConnectionState.done ? 'بيحمّل…' : null),
            items: items,
            onChanged: (v) => _values[f.key] = v,
            validator: req,
          );
        },
      );
    }
    if (f.type == 'date') {
      final ctl = TextEditingController(text: _values[f.key] == null ? '' : '${_values[f.key]}'.split('T').first);
      return TextFormField(
        controller: ctl,
        readOnly: true,
        decoration: InputDecoration(labelText: label, suffixIcon: const Icon(Icons.event)),
        validator: req,
        onTap: () async {
          final d = await showDatePicker(context: context, firstDate: DateTime(2020), lastDate: DateTime(2035), initialDate: DateTime.tryParse(ctl.text) ?? DateTime.now());
          if (d != null) {
            final s = '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
            ctl.text = s;
            _values[f.key] = s;
          }
        },
      );
    }
    return _text(f, label, req);
  }

  Widget _text(StaffField f, String label, String? Function(Object?) req) {
    final numeric = const {'money', 'int', 'number', 'pct', 'rating'}.contains(f.type);
    return TextFormField(
      initialValue: _values[f.key] == null ? '' : '${_values[f.key]}',
      maxLines: f.type == 'textarea' ? 4 : 1,
      keyboardType: numeric ? const TextInputType.numberWithOptions(decimal: true) : (f.key.contains('phone') ? TextInputType.phone : null),
      textDirection: numeric || f.key.contains('phone') || f.key.contains('email') ? TextDirection.ltr : null,
      decoration: InputDecoration(labelText: label, helperText: f.hint),
      validator: (v) {
        final r = req(v);
        if (r != null) return r;
        if (numeric && v != null && v.trim().isNotEmpty && num.tryParse(v.trim()) == null) return 'رقم بس';
        return null;
      },
      onSaved: (v) {
        final t = (v ?? '').trim();
        _values[f.key] = t.isEmpty ? null : (numeric ? num.tryParse(t) : t);
      },
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(_editing ? 'تعديل' : '${widget.entity.title}: جديد')),
        body: Form(
          key: _form,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
            for (final f in _fields) Padding(padding: const EdgeInsets.only(bottom: 12), child: _input(f)),
          ]),
        ),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'بيحفظ…' : 'حفظ')),
          ),
        ),
      );
}

/// Shortcut used by tests and the app entry point.
/// `same-origin` = the web build served from the same site as `/api`.
StaffApi staffApiFor(String baseUrl) => StaffApi(ApiClient(baseUrl: baseUrl == 'same-origin' ? Uri.base.origin : baseUrl, area: 'staff'));
