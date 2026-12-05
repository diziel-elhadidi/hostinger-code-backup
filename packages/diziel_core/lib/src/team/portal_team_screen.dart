import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api/portal_service.dart';
import '../app/services.dart';
import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';

/// The employees of a client or owner: the account owner adds them and chooses what each may do.
/// A new account works only after the company approves it. The temporary password is shown once.
class PortalTeamScreen extends StatefulWidget {
  const PortalTeamScreen({super.key});

  @override
  State<PortalTeamScreen> createState() => _PortalTeamScreenState();
}

class _PortalTeamScreenState extends State<PortalTeamScreen> {
  Future<PortalTeam>? _data;
  bool _busy = false;

  PortalService get _portal => ServicesScope.of(context).portal;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _data ??= _portal.team();
  }

  void _reload() => setState(() => _data = _portal.team());

  Future<void> _showSecret(String title, String username, String password, {String? extra}) => showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (context) => AlertDialog(
          title: Text(title),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [const Text('اسم الدخول: '), CodeText(username)]),
            Row(children: [const Text('كلمة السر المؤقتة: '), CodeText(password)]),
            const SizedBox(height: 8),
            const Text('كلمة السر بتظهر مرة واحدة بس. ابعتها للموظف دلوقتي، وهيغيّرها أول ما يدخل.'),
            if (extra != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(extra)),
          ]),
          actions: [
            TextButton(onPressed: () => Clipboard.setData(ClipboardData(text: 'اسم الدخول: $username\nكلمة السر: $password')), child: const Text('انسخ')),
            FilledButton(onPressed: () => Navigator.pop(context), child: const Text('تمام')),
          ],
        ),
      );

  Future<Map<String, bool>?> _pickPerms(PortalTeam team, {required String title, required Map<String, bool> initial, TextEditingController? name}) {
    final perms = {for (final k in team.labels.keys) k: initial[k] == true};
    return showModalBottomSheet<Map<String, bool>>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
          child: ListView(shrinkWrap: true, children: [
            Text(title, style: Theme.of(context).textTheme.titleLarge),
            if (name != null) ...[const SizedBox(height: 8), TextField(controller: name, decoration: const InputDecoration(labelText: 'اسم الموظف'))],
            const SizedBox(height: 8),
            for (final e in team.labels.entries)
              SwitchListTile(contentPadding: EdgeInsets.zero, title: Text(e.value), value: perms[e.key] == true, onChanged: (v) => setSheet(() => perms[e.key] = v)),
            const SizedBox(height: 8),
            FilledButton(onPressed: () => Navigator.pop(context, perms), child: const Text('احفظ')),
          ]),
        ),
      ),
    );
  }

  Future<void> _add(PortalTeam team) async {
    final name = TextEditingController();
    final perms = await _pickPerms(team, title: 'موظف جديد', initial: const {}, name: name);
    final n = name.text.trim();
    name.dispose();
    if (perms == null || !mounted) return;
    if (n.length < 3) return showError(context, 'اكتب اسم الموظف (3 حروف على الأقل).');
    setState(() => _busy = true);
    try {
      final r = await _portal.addTeamMember(n, perms);
      _reload();
      if (mounted) await _showSecret('اتعمل حساب $n', r.username, r.password, extra: r.pending ? 'الحساب هيشتغل بعد ما الشركة توافق عليه.' : null);
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _edit(PortalTeam team, TeamAccount m) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(title: Text(m.name, style: Theme.of(context).textTheme.titleMedium), subtitle: Text(m.statusAr)),
          ListTile(leading: const Icon(Icons.tune), title: const Text('الصلاحيات'), onTap: () => Navigator.pop(context, 'perms')),
          if (!m.pending && !m.rejected) ListTile(leading: Icon(m.active ? Icons.block : Icons.check_circle_outline), title: Text(m.active ? 'إيقاف الحساب' : 'تفعيل الحساب'), onTap: () => Navigator.pop(context, 'active')),
          ListTile(leading: const Icon(Icons.lock_reset), title: const Text('كلمة سر جديدة'), onTap: () => Navigator.pop(context, 'reset')),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    setState(() => _busy = true);
    try {
      switch (choice) {
        case 'perms':
          final perms = await _pickPerms(team, title: 'صلاحيات ${m.name}', initial: m.perms);
          if (perms != null) await _portal.updateTeamMember(m.id, perms: perms);
        case 'active':
          await _portal.updateTeamMember(m.id, active: !m.active);
        case 'reset':
          final pw = await _portal.updateTeamMember(m.id, reset: true);
          if (pw != null && mounted) await _showSecret('كلمة سر جديدة', m.username, pw);
      }
      _reload();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<PortalTeam>(
        future: _data,
        builder: (context, snap) {
          final team = snap.data;
          return Scaffold(
            appBar: AppBar(title: const Text('الموظفين والصلاحيات')),
            floatingActionButton: team == null ? null : FloatingActionButton.extended(onPressed: _busy ? null : () => _add(team), icon: const Icon(Icons.person_add_alt_1), label: const Text('موظف جديد')),
            body: Builder(builder: (context) {
              if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
              if (snap.hasError) {
                return Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Text(snap.error is AuthException ? (snap.error as AuthException).messageAr : 'ما قدرناش نحمّل الموظفين.', textAlign: TextAlign.center),
                      const SizedBox(height: 12),
                      OutlinedButton(onPressed: _reload, child: const Text('جرّب تاني')),
                    ]),
                  ),
                );
              }
              final t = snap.data!;
              if (t.members.isEmpty) {
                return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('لسه ما ضفتش موظفين. دوس "موظف جديد" وحدّد يعمل إيه.', textAlign: TextAlign.center)));
              }
              return RefreshIndicator(
                onRefresh: () async => _reload(),
                child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
                  for (final m in t.members)
                    Card(
                      child: ListTile(
                        title: Text(m.name),
                        subtitle: Text([m.statusAr, m.username].join(' · ')),
                        trailing: Icon(m.rejected ? Icons.cancel_outlined : m.pending ? Icons.hourglass_top : (m.active ? Icons.check_circle : Icons.pause_circle_outline), color: m.rejected ? DzColors.danger : m.active ? DzColors.success : DzColors.muted),
                        onTap: _busy ? null : () => _edit(t, m),
                      ),
                    ),
                ]),
              );
            }),
          );
        },
      );
}
