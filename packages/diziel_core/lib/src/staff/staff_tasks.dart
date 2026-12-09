import 'package:flutter/material.dart';

import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';
import 'staff_api.dart';
import 'staff_screens.dart';

String staffError(Object e) => e is AuthException ? e.messageAr : 'حصلت مشكلة. جرّب تاني';

/// مهامي: the tasks assigned to this employee, the ones waiting for their
/// decision, and the ones already closed. The actions are the staff system's
/// own: start, finish with a result and a proof, approve or send back.
class MyTasksScreen extends StatefulWidget {
  const MyTasksScreen({super.key});

  @override
  State<MyTasksScreen> createState() => _MyTasksScreenState();
}

class _MyTasksScreenState extends State<MyTasksScreen> {
  Future<List<StaffTask>>? _future;
  String _tab = 'mine';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _future ??= StaffScope.of(context).api.tasks();
  }

  Future<void> _reload() async {
    final api = StaffScope.of(context).api;
    setState(() => _future = api.tasks());
    await _future!.catchError((_) => <StaffTask>[]);
  }

  /// Mine first, then anything late or due today; closed tasks go last.
  int _rank(StaffTask t) => t.late ? 0 : (t.dueToday ? 1 : 2);

  List<StaffTask> _filter(List<StaffTask> all, StaffSession s) {
    final me = s.employee;
    final list = switch (_tab) {
      'review' => [for (final t in all) if (t.waitingApproval) t],
      'done' => [for (final t in all) if (t.done) t],
      _ => [for (final t in all) if (t.open && (me.isEmpty || t.assignee == me)) t],
    };
    list.sort((a, b) {
      final r = _rank(a).compareTo(_rank(b));
      return r != 0 ? r : a.due.compareTo(b.due);
    });
    return list;
  }

  Future<void> _open(StaffTask t) async {
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _TaskSheet(task: t, onChanged: _reload),
    );
    if (changed == true) await _reload();
  }

  @override
  Widget build(BuildContext context) {
    final s = StaffScope.of(context).session;
    return FutureBuilder<List<StaffTask>>(
      future: _future,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (snap.hasError) {
          return ListView(children: [
            DzErrorRetry(message: staffError(snap.error!), onRetry: _reload),
          ]);
        }
        final all = snap.data ?? const <StaffTask>[];
        final rows = _filter(all, s);
        return RefreshIndicator(
          onRefresh: _reload,
          child: Column(children: [
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Row(children: [
                for (final (key, label) in const [('mine', 'عليا'), ('review', 'مستنية اعتمادي'), ('done', 'خلصت')])
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(label),
                      selected: _tab == key,
                      onSelected: (_) => setState(() => _tab = key),
                    ),
                  ),
              ]),
            ),
            if (s.employee.isEmpty)
              const Padding(
                padding: EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: Text('حسابك مش مربوط بسجل موظف، فبتشوف كل المهام المفتوحة.',
                    style: TextStyle(fontSize: DzFont.small, color: DzColors.muted)),
              ),
            Expanded(
              child: rows.isEmpty
                  ? ListView(children: [
                      DzEmptyState(
                        icon: Icons.task_alt,
                        title: _tab == 'done' ? 'مفيش مهام مقفولة' : 'مفيش مهام عليك',
                        line: _tab == 'review' ? 'أول ما حد يبعت مهمة للاعتماد هتلاقيها هنا.' : 'أول ما يتسندلك شغل هيظهر هنا.',
                      ),
                    ])
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
                      itemCount: rows.length,
                      itemBuilder: (_, i) => _TaskCard(task: rows[i], onTap: () => _open(rows[i])),
                    ),
            ),
          ]),
        );
      },
    );
  }
}

class _TaskCard extends StatelessWidget {
  const _TaskCard({required this.task, required this.onTap});
  final StaffTask task;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final bits = [
      if (task.project.isNotEmpty) task.project,
      if (task.due.isNotEmpty) 'الموعد ${task.due.length >= 10 ? task.due.substring(0, 10) : task.due}',
      if (task.assigneeName.isNotEmpty) task.assigneeName,
      if (task.priority.isNotEmpty) task.priority,
    ];
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(DzRadius.lg),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(DzSpace.md),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(
                child: Text(task.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
              ),
              const SizedBox(width: 8),
              StatusChip(text: task.status),
            ]),
            if (bits.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(bits.join(' · '), style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted)),
            ],
            if (task.late || task.dueToday || (task.waitingApproval && task.proof.isEmpty)) ...[
              const SizedBox(height: 8),
              Wrap(spacing: 6, runSpacing: 6, children: [
                if (task.late) const StatusChip(text: 'فاتت الموعد', tone: DzColors.danger),
                if (task.dueToday) const StatusChip(text: 'الموعد النهاردة', tone: DzColors.warning),
                if (task.waitingApproval && task.proof.isEmpty) const StatusChip(text: 'مفيش إثبات', tone: DzColors.danger),
              ]),
            ],
          ]),
        ),
      ),
    );
  }
}

/// A status word in the colour the staff system uses for it.
class StatusChip extends StatelessWidget {
  const StatusChip({super.key, required this.text, this.tone});
  final String text;
  final Color? tone;

  static Color colorOf(String status) => switch (status) {
        'قيد التنفيذ' || 'جاري التنفيذ' || 'في الطريق' => DzColors.blue,
        'بانتظار الاعتماد' || 'بانتظار الموافقة' || 'قيد المراجعة' => DzColors.warning,
        'مكتملة' || 'منفذ' || 'معتمد' || 'تم التسليم' => DzColors.success,
        'مرفوض' || 'ملغاة' || 'ملغي' => DzColors.danger,
        _ => DzColors.muted,
      };

  @override
  Widget build(BuildContext context) {
    final c = tone ?? colorOf(text);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: c.withValues(alpha: 0.55)),
      ),
      child: Text(text, style: TextStyle(color: c, fontWeight: FontWeight.w600, fontSize: 12)),
    );
  }
}

/// One task in a sheet: what it is, its proof, and the buttons the server
/// allows (start / finish / approve / send back).
class _TaskSheet extends StatefulWidget {
  const _TaskSheet({required this.task, required this.onChanged});
  final StaffTask task;
  final Future<void> Function() onChanged;

  @override
  State<_TaskSheet> createState() => _TaskSheetState();
}

class _TaskSheetState extends State<_TaskSheet> {
  bool _busy = false;

  StaffTask get t => widget.task;

  Future<void> _run(Future<void> Function() work) async {
    setState(() => _busy = true);
    try {
      await work();
      if (mounted) Navigator.of(context).pop(true);
    } on AuthException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.messageAr)));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(staffError(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _start() => _run(() => StaffScope.of(context).api.taskAction(t.code, 'start'));

  /// Finishing: a result line always, and a proof first when the task needs
  /// approval (the server refuses to send one up without it).
  Future<void> _finish() async {
    final api = StaffScope.of(context).api;
    final result = TextEditingController(text: t.result);
    final proof = TextEditingController(text: t.proof);
    final needProof = t.needsApproval && t.proof.isEmpty;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('خلّصت المهمة'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            if (needProof) ...[
              TextField(
                controller: proof,
                decoration: const InputDecoration(labelText: 'الإثبات (رابط صورة أو ملف أو مرجع) *'),
                textDirection: TextDirection.ltr,
              ),
              const SizedBox(height: 12),
              const Text('المهمة دي محتاجة اعتماد، والسيرفر مش هيقبلها من غير إثبات.',
                  style: TextStyle(fontSize: DzFont.small, color: DzColors.warning)),
              const SizedBox(height: 12),
            ],
            TextField(
              controller: result,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'إيه اللي اتعمل'),
            ),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('إلغاء')),
          FilledButton(
            onPressed: () {
              if (needProof && proof.text.trim().isEmpty) {
                ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(content: Text('اكتب الإثبات الأول')));
                return;
              }
              Navigator.of(ctx).pop(true);
            },
            child: const Text('تم'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    await _run(() async {
      if (proof.text.trim().isNotEmpty && proof.text.trim() != t.proof) {
        await api.updateTask(t.code, {'proof_url': proof.text.trim()});
      }
      await api.taskAction(t.code, 'done', note: result.text.trim());
    });
  }

  Future<void> _decide({required bool approve}) async {
    final api = StaffScope.of(context).api;
    final note = TextEditingController();
    if (!approve) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('إرجاع المهمة للتنفيذ'),
          content: TextField(
            controller: note,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'سبب الرفض *'),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('إلغاء')),
            FilledButton(
              onPressed: () {
                if (note.text.trim().isEmpty) {
                  ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(content: Text('اكتب سبب الرفض')));
                  return;
                }
                Navigator.of(ctx).pop(true);
              },
              child: const Text('إرجاع'),
            ),
          ],
        ),
      );
      if (ok != true) return;
    }
    await _run(() => api.taskAction(t.code, approve ? 'approve' : 'reject', note: note.text.trim()));
  }

  @override
  Widget build(BuildContext context) {
    final s = StaffScope.of(context).session;
    final mine = s.employee.isNotEmpty && t.assignee == s.employee;
    final canDecide = t.waitingApproval && (s.isAdmin || !mine);
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(DzSpace.md, DzSpace.md, DzSpace.md, DzSpace.md),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(t.title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900))),
              StatusChip(text: t.status),
            ]),
            const SizedBox(height: 6),
            Text(t.code, style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted, fontFeatures: [FontFeature.tabularFigures()])),
            if (t.details.isNotEmpty) ...[
              const SizedBox(height: DzSpace.md),
              Text(t.details),
            ],
            if (t.result.isNotEmpty) ...[
              const SizedBox(height: DzSpace.md),
              const Text('ما تم تنفيذه', style: TextStyle(fontSize: DzFont.small, color: DzColors.muted)),
              Text(t.result),
            ],
            if (t.proof.isNotEmpty) ...[
              const SizedBox(height: DzSpace.sm),
              const Text('الإثبات', style: TextStyle(fontSize: DzFont.small, color: DzColors.muted)),
              SelectableText(t.proof, textDirection: TextDirection.ltr),
            ],
            if (t.rejectReason.isNotEmpty) ...[
              const SizedBox(height: DzSpace.sm),
              Text('اترجعت: ${t.rejectReason}', style: const TextStyle(color: DzColors.danger)),
            ],
            const SizedBox(height: DzSpace.lg),
            if (_busy)
              const Center(child: Padding(padding: EdgeInsets.all(8), child: CircularProgressIndicator()))
            else
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (t.status == 'جديدة') FilledButton.icon(onPressed: _start, icon: const Icon(Icons.play_arrow), label: const Text('ابدأ')),
                if (t.open && (mine || s.isAdmin))
                  FilledButton.icon(
                    onPressed: _finish,
                    icon: const Icon(Icons.check),
                    label: Text(t.needsApproval ? 'خلّصتها وابعت للاعتماد' : 'خلّصتها'),
                  ),
                if (canDecide) ...[
                  FilledButton.icon(onPressed: () => _decide(approve: true), icon: const Icon(Icons.verified_outlined), label: const Text('اعتمد')),
                  OutlinedButton.icon(onPressed: () => _decide(approve: false), icon: const Icon(Icons.undo), label: const Text('ارجعها')),
                ],
              ]),
          ]),
        ),
      ),
    );
  }
}
