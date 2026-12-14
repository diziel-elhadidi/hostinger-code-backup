import 'package:flutter/material.dart';

import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';
import 'staff_api.dart';
import 'staff_screens.dart';
import 'staff_tasks.dart';

/// الموافقات: everything waiting for this employee's decision — a client, a
/// truck, a driver, a request or a trip — with approve and reject. The server
/// refuses an approval whose own references are still pending, and the reason
/// shows on the card.
class StaffApprovalsScreen extends StatefulWidget {
  const StaffApprovalsScreen({super.key});

  @override
  State<StaffApprovalsScreen> createState() => _StaffApprovalsScreenState();
}

class _StaffApprovalsScreenState extends State<StaffApprovalsScreen> {
  Future<StaffApprovals>? _future;
  String? _busy;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _future ??= StaffScope.of(context).api.approvals();
  }

  Future<void> _reload() async {
    setState(() => _future = StaffScope.of(context).api.approvals());
    await _future!.catchError((_) => StaffApprovals(const {}));
  }

  Future<void> _decide(Map<String, dynamic> rec, bool approve) async {
    final api = StaffScope.of(context).api;
    final entity = '${rec['entity'] ?? ''}';
    final code = '${rec['code'] ?? ''}';
    if (entity.isEmpty || code.isEmpty) return;
    final note = TextEditingController();
    if (!approve) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('رفض ${rec['label'] ?? code}'),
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
              child: const Text('ارفض'),
            ),
          ],
        ),
      );
      if (ok != true) return;
    }
    setState(() => _busy = code);
    try {
      await api.decideApproval(entity, code, approve: approve, note: note.text.trim());
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(approve ? 'اتعمد ${rec['label'] ?? code}' : 'اترفض ${rec['label'] ?? code}')));
      await _reload();
    } on AuthException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.messageAr)));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('الموافقات')),
        body: FutureBuilder<StaffApprovals>(
          future: _future,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return ListView(children: [DzErrorRetry(message: staffError(snap.error!), onRetry: _reload)]);
            final data = snap.data!;
            final records = data.records;
            final others = data.signups.length + data.team.length;
            return RefreshIndicator(
              onRefresh: _reload,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(DzSpace.md, DzSpace.sm, DzSpace.md, DzSpace.lg),
                children: [
                  if (others > 0)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(DzSpace.md),
                        child: Text(
                          'فيه كمان $others طلب تسجيل أو حساب فريق مستني مراجعة. دي بتتراجع من لوحة التحكم (مستندات وصور).',
                          style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted),
                        ),
                      ),
                    ),
                  if (records.isEmpty)
                    const DzEmptyState(icon: Icons.verified_outlined, title: 'مفيش حاجة مستنية قرارك', line: 'كل السجلات اللي بتخصك معتمدة.'),
                  for (final r in records) _ApprovalCard(rec: r, busy: _busy == '${r['code']}', onApprove: () => _decide(r, true), onReject: () => _decide(r, false)),
                ],
              ),
            );
          },
        ),
      );
}

class _ApprovalCard extends StatelessWidget {
  const _ApprovalCard({required this.rec, required this.busy, required this.onApprove, required this.onReject});
  final Map<String, dynamic> rec;
  final bool busy;
  final VoidCallback onApprove;
  final VoidCallback onReject;

  @override
  Widget build(BuildContext context) {
    final blocked = '${rec['blocked'] ?? ''}'.trim();
    final waiting = '${rec['waiting'] ?? ''}'.trim();
    final by = '${rec['by'] ?? ''}'.trim();
    final at = '${rec['at'] ?? ''}'.trim();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(DzSpace.md),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text('${rec['label'] ?? rec['code'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15))),
            StatusChip(text: '${rec['kind'] ?? ''}'),
          ]),
          if ('${rec['sub'] ?? ''}'.trim().isNotEmpty) ...[
            const SizedBox(height: 4),
            Text('${rec['sub']}', style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted)),
          ],
          const SizedBox(height: 4),
          Text(
            [rec['code'], if (by.isNotEmpty) 'سجّله $by', if (at.length >= 10) at.substring(0, 10)].where((x) => '$x'.trim().isNotEmpty).join(' · '),
            style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted),
          ),
          if (waiting.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(waiting, style: const TextStyle(fontSize: DzFont.small, color: DzColors.warning)),
          ],
          if (blocked.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(blocked, style: const TextStyle(fontSize: DzFont.small, color: DzColors.danger)),
          ],
          const SizedBox(height: DzSpace.md),
          if (busy)
            const Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)))
          else
            Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton.icon(
                onPressed: blocked.isEmpty ? onApprove : null,
                icon: const Icon(Icons.check),
                label: const Text('اعتماد'),
              ),
              OutlinedButton.icon(onPressed: onReject, icon: const Icon(Icons.close), label: const Text('رفض')),
            ]),
        ]),
      ),
    );
  }
}
