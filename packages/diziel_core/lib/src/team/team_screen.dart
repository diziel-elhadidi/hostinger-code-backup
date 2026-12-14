import 'package:flutter/material.dart';

import '../app/services.dart';
import '../auth/auth_controller.dart';
import '../auth/auth_repository.dart';
import '../search/search.dart';
import '../search/search_filter_bar.dart';
import '../theme/app_theme.dart';
import '../validation/egypt.dart';
import '../widgets/common.dart';
import 'team.dart';
import 'team_repository.dart';

/// "My employees": the client, owner or agent adds employees and picks
/// their permissions (spec §3.1, §20).
class TeamScreen extends StatefulWidget {
  const TeamScreen({super.key, required this.kind});

  final EmployerKind kind;

  @override
  State<TeamScreen> createState() => _TeamScreenState();
}

class _TeamScreenState extends State<TeamScreen> {
  List<TeamMember>? _members;
  final _query = ListQuery<TeamMember>();

  static final _groups = <FilterGroup<TeamMember>>[
    FilterGroup('الحالة', [
      for (final s in MemberStatus.values) FilterOption(s.labelAr, (m) => m.status == s),
    ]),
    FilterGroup('عنده صلاحية على', [
      for (final g in PermissionGroup.values)
        FilterOption(g.labelAr, (m) => m.permissions.any((p) => p.group == g)),
    ]),
  ];

  static final _sorts = <SortOption<TeamMember>>[
    SortOption('الاسم', (a, b) => a.name.compareTo(b.name)),
    SortOption('الحالة', (a, b) => a.status.index.compareTo(b.status.index)),
    SortOption('الأكتر صلاحيات', (a, b) => b.permissions.length.compareTo(a.permissions.length)),
  ];

  TeamContext _ctx(BuildContext context) {
    final account = AuthScope.of(context).account!;
    return TeamContext(employerId: account.id, kind: widget.kind, actorId: account.id);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_members == null) _reload();
  }

  Future<void> _reload() async {
    final members = await ServicesScope.of(context).team.members(_ctx(context));
    if (mounted) setState(() => _members = members);
  }

  Future<void> _guard(Future<void> Function() action) async {
    try {
      await action();
      await _reload();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    }
  }

  Future<void> _openEditor({TeamMember? member}) async {
    final result = await showModalBottomSheet<_EditorResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _MemberEditor(kind: widget.kind, member: member),
    );
    if (result == null || !mounted) return;
    final repo = ServicesScope.of(context).team;
    final ctx = _ctx(context);
    await _guard(() async {
      if (member == null) {
        await repo.invite(ctx, phone: result.phone, name: result.name, jobTitle: result.jobTitle, permissions: result.permissions);
      } else {
        await repo.updatePermissions(ctx, member.id, result.permissions);
      }
    });
  }

  Future<void> _memberActions(TeamMember m) async {
    final repo = ServicesScope.of(context).team;
    final ctx = _ctx(context);
    final action = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(title: Text(m.name), subtitle: Text(m.jobTitle)),
            ListTile(leading: const Icon(Icons.tune), title: const Text('تعديل الصلاحيات'), onTap: () => Navigator.pop(context, 'edit')),
            ListTile(
              leading: Icon(m.status == MemberStatus.suspended ? Icons.play_arrow : Icons.pause),
              title: Text(m.status == MemberStatus.suspended ? 'رجّعه للشغل' : 'إيقاف مؤقت'),
              subtitle: m.status == MemberStatus.suspended ? null : const Text('بيخرج من التطبيق فوراً'),
              onTap: () => Navigator.pop(context, 'suspend'),
            ),
            ListTile(
              leading: const Icon(Icons.person_remove, color: DzColors.danger),
              title: const Text('شيله من الفريق', style: TextStyle(color: DzColors.danger)),
              subtitle: const Text('شغله القديم يفضل متسجل باسمه'),
              onTap: () => Navigator.pop(context, 'remove'),
            ),
          ],
        ),
      ),
    );
    if (!mounted) return;
    switch (action) {
      case 'edit':
        await _openEditor(member: m);
      case 'suspend':
        await _guard(() => repo.setSuspended(ctx, m.id, m.status != MemberStatus.suspended));
      case 'remove':
        final ok = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: Text('تشيل ${m.name}؟'),
            content: const Text('هيفقد كل صلاحياته عندك. تقدر تضيفه تاني بعدين.'),
            actions: [
              TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('رجوع')),
              FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('شيله')),
            ],
          ),
        );
        if (ok == true) await _guard(() => repo.remove(ctx, m.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final members = _members;
    return Scaffold(
      appBar: AppBar(title: const Text('الموظفين والصلاحيات')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openEditor(),
        icon: const Icon(Icons.person_add),
        label: const Text('ضيف موظف'),
      ),
      body: members == null
          ? const Center(child: CircularProgressIndicator())
          : members.isEmpty
              ? ComingNext(
                  icon: Icons.groups_outlined,
                  title: 'لسه ما ضفتش موظفين',
                  message: 'ضيف موظف برقم موبايله واختار يقدر يعمل إيه. '
                      'هيدخل من تطبيق ${widget.kind == EmployerKind.client ? 'طالب الخدمة' : 'مؤدي الخدمة'} بحسابه هو.',
                )
              : _buildList(members),
    );
  }

  Widget _buildList(List<TeamMember> members) {
    final shown = _query.apply(
      members,
      searchFields: (m) => [m.name, m.phone, m.jobTitle, ...m.permissions.map((p) => p.labelAr)],
      groups: _groups,
      sorts: _sorts,
    );
    return ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                  itemCount: shown.length + 1,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (context, i) {
                    if (i == 0) {
                      return SearchFilterBar<TeamMember>(
                        query: _query,
                        onChanged: () => setState(() {}),
                        hint: 'دوّر بالاسم أو الموبايل أو الوظيفة أو الصلاحية',
                        total: members.length,
                        shown: shown.length,
                        groups: _groups,
                        sorts: _sorts,
                      );
                    }
                    final m = shown[i - 1];
                    return Card(
                      child: ListTile(
                        leading: CircleAvatar(child: Text(m.name.isEmpty ? '؟' : m.name.characters.first)),
                        title: Text(m.name),
                        subtitle: Text('${m.jobTitle} · ${m.permissions.length} صلاحية'),
                        trailing: _StatusChip(m.status),
                        onTap: () => _memberActions(m),
                      ),
                    );
                  },
                );
  }
}

class _StatusChip extends StatelessWidget {
  const _StatusChip(this.status);

  final MemberStatus status;

  @override
  Widget build(BuildContext context) {
    final color = switch (status) {
      MemberStatus.active => DzColors.success,
      MemberStatus.invited => DzColors.warning,
      MemberStatus.suspended => DzColors.danger,
    };
    return Text(status.labelAr, style: TextStyle(color: color, fontWeight: FontWeight.w600));
  }
}

class _EditorResult {
  const _EditorResult(this.phone, this.name, this.jobTitle, this.permissions);
  final String phone;
  final String name;
  final String jobTitle;
  final Set<TeamPermission> permissions;
}

class _MemberEditor extends StatefulWidget {
  const _MemberEditor({required this.kind, this.member});

  final EmployerKind kind;
  final TeamMember? member;

  @override
  State<_MemberEditor> createState() => _MemberEditorState();
}

class _MemberEditorState extends State<_MemberEditor> {
  final _form = GlobalKey<FormState>();
  late final _phone = TextEditingController(text: widget.member?.phone);
  late final _name = TextEditingController(text: widget.member?.name);
  late final _title = TextEditingController(text: widget.member?.jobTitle);
  late Set<TeamPermission> _perms =
      widget.member?.permissions ?? TeamTemplate.operations.permissionsFor(widget.kind);

  bool get _isNew => widget.member == null;

  @override
  void dispose() {
    _phone.dispose();
    _name.dispose();
    _title.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final available = TeamPermission.availableFor(widget.kind);
    final groups = PermissionGroup.values.where((g) => available.any((p) => p.group == g));
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: Form(
        key: _form,
        child: ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.all(20),
          children: [
            Text(_isNew ? 'موظف جديد' : 'صلاحيات ${widget.member!.name}', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 16),
            if (_isNew) ...[
              TextFormField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                textDirection: TextDirection.ltr,
                decoration: const InputDecoration(labelText: 'رقم موبايل الموظف'),
                validator: validateMobileField,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _name,
                decoration: const InputDecoration(labelText: 'الاسم'),
                validator: (v) => (v == null || v.trim().length < 3) ? 'اكتب اسم الموظف' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _title,
                decoration: const InputDecoration(labelText: 'الوظيفة', hintText: 'مثلاً: محاسب، مشرف تشغيل'),
              ),
              const SizedBox(height: 16),
            ],
            Text('قوالب جاهزة', style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final t in TeamTemplate.values)
                  ActionChip(
                    label: Text(t.labelAr),
                    onPressed: () => setState(() => _perms = t.permissionsFor(widget.kind)),
                  ),
              ],
            ),
            for (final g in groups) ...[
              const SizedBox(height: 16),
              Text(g.labelAr, style: Theme.of(context).textTheme.titleSmall),
              for (final p in available.where((p) => p.group == g))
                CheckboxListTile(
                  value: _perms.contains(p),
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: Text(p.labelAr),
                  onChanged: (on) => setState(() => _perms = on == true ? {..._perms, p} : ({..._perms}..remove(p))),
                ),
            ],
            if (widget.kind != EmployerKind.client)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'تغيير الحساب اللي بتستلم عليه فلوسك بتعمله إنت بس، ومش بيتدّي لأي موظف.',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: () {
                if (_isNew && !_form.currentState!.validate()) return;
                Navigator.pop(context, _EditorResult(_phone.text, _name.text, _title.text, _perms));
              },
              child: Text(_isNew ? 'ابعت الدعوة' : 'حفظ الصلاحيات'),
            ),
          ],
        ),
      ),
    );
  }
}
