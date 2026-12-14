import 'package:flutter/material.dart';

import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/shell.dart';
import '../widgets/states.dart';
import 'staff_api.dart';
import 'staff_approvals.dart';
import 'staff_screens.dart';
import 'staff_tasks.dart';

String _num(num v) {
  final s = v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(2);
  final parts = s.split('.');
  final digits = parts[0];
  final out = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) out.write(',');
    out.write(digits[i]);
  }
  return parts.length > 1 ? '$out.${parts[1]}' : '$out';
}

/// الرئيسية: the numbers the staff system opens with — what is open, what is
/// waiting for a decision, the stage counts and today's reminders — in one
/// server call instead of one request per section.
class StaffDashboardScreen extends StatefulWidget {
  const StaffDashboardScreen({super.key, required this.roleEntities});
  final List<String> roleEntities;

  @override
  State<StaffDashboardScreen> createState() => _StaffDashboardScreenState();
}

class _StaffDashboardScreenState extends State<StaffDashboardScreen> {
  Future<StaffHome>? _home;
  int _approvals = 0;
  int _openTasks = 0;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _home ??= _load();
  }

  Future<StaffHome> _load() async {
    final api = StaffScope.of(context).api;
    final s = StaffScope.of(context).session;
    final home = await api.home();
    if (s.canApprove) {
      try {
        _approvals = await api.approvalsCount();
      } catch (_) {
        _approvals = 0;
      }
    }
    try {
      final tasks = await api.tasks();
      _openTasks = tasks.where((t) => t.open && (s.employee.isEmpty || t.assignee == s.employee)).length;
    } catch (_) {
      _openTasks = 0;
    }
    return home;
  }

  Future<void> _reload() async {
    setState(() => _home = _load());
    await _home!.catchError((_) => StaffHome(const {}));
  }

  void _openSection(StaffEntity e) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EntityListScreen(entity: e)));

  @override
  Widget build(BuildContext context) {
    final s = StaffScope.of(context).session;
    return FutureBuilder<StaffHome>(
      future: _home,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (snap.hasError) return ListView(children: [DzErrorRetry(message: staffError(snap.error!), onRetry: _reload)]);
        final h = snap.data!;
        final t = Theme.of(context).textTheme;
        return RefreshIndicator(
          onRefresh: _reload,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(DzSpace.md, DzSpace.md, DzSpace.md, DzSpace.lg),
            children: [
              Text('أهلاً ${s.name}', style: t.headlineSmall?.copyWith(fontWeight: FontWeight.w900)),
              Text(s.roleName, style: const TextStyle(color: DzColors.muted)),
              const SizedBox(height: DzSpace.md),
              StatsCard(
                title: 'الشغل دلوقتي',
                stats: [
                  ('${h.num0('offers')}', 'عروض'),
                  ('${h.num0('operations')}', 'عمليات'),
                  ('${h.num0('clients')}', 'عملاء'),
                  ('${h.num0('trucks')}', 'شاحنات'),
                ],
              ),
              if (h.finance.isNotEmpty && (h.money('receivable') != 0 || h.money('payable') != 0)) ...[
                const SizedBox(height: DzSpace.sm),
                StatsCard(
                  title: 'الفلوس',
                  stats: [
                    (_num(h.money('receivable')), 'لينا عند العملاء'),
                    (_num(h.money('payable')), 'علينا للموردين'),
                    ('${(h.finance['ready_to_settle'] as num?)?.toInt() ?? 0}', 'جاهز للتسوية'),
                  ],
                ),
              ],
              const SizedBox(height: DzSpace.md),
              Row(children: [
                if (s.canApprove)
                  Expanded(
                    child: _DecisionTile(
                      icon: Icons.verified_outlined,
                      label: 'موافقات مستنياك',
                      value: '$_approvals',
                      color: DzColors.warning,
                      onTap: () async {
                        await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const StaffApprovalsScreen()));
                        await _reload();
                      },
                    ),
                  ),
                if (s.canApprove) const SizedBox(width: DzSpace.sm),
                Expanded(
                  child: _DecisionTile(
                    icon: Icons.task_alt,
                    label: 'مهام مفتوحة',
                    value: '$_openTasks',
                    color: DzColors.blue,
                    onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                      builder: (_) => Scaffold(appBar: AppBar(title: const Text('مهامي')), body: const MyTasksScreen()),
                    )),
                  ),
                ),
              ]),
              if (h.activities.isNotEmpty) ...[
                const SizedBox(height: DzSpace.md),
                const _SectionTitle('تذكيرات'),
                for (final a in h.activities) _ReminderTile(activity: a),
              ],
              if (_alerts(h).isNotEmpty) ...[
                const SizedBox(height: DzSpace.md),
                const _SectionTitle('محتاج انتباه'),
                Wrap(spacing: 8, runSpacing: 8, children: _alerts(h)),
              ],
              if (h.byStatus('offers_by_status').isNotEmpty) ...[
                const SizedBox(height: DzSpace.md),
                const _SectionTitle('العروض بمراحلها'),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final (label, n) in h.byStatus('offers_by_status')) StatusChip(text: '$label $n'),
                ]),
              ],
              if (h.byStatus('ops_by_status').isNotEmpty) ...[
                const SizedBox(height: DzSpace.md),
                const _SectionTitle('العمليات بحالتها'),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final (label, n) in h.byStatus('ops_by_status')) StatusChip(text: '$label $n'),
                ]),
              ],
              if (widget.roleEntities.isNotEmpty) ...[
                const SizedBox(height: DzSpace.md),
                const _SectionTitle('أقسامك'),
                for (final k in widget.roleEntities)
                  if (s.entities[k] != null)
                    Card(
                      child: ListTile(
                        leading: const Icon(Icons.folder_outlined),
                        title: Text(s.entities[k]!.title),
                        trailing: const Icon(Icons.chevron_left),
                        onTap: () => _openSection(s.entities[k]!),
                      ),
                    ),
              ],
            ],
          ),
        );
      },
    );
  }

  /// The counts worth a colour: an alert is only shown when it has a number.
  List<Widget> _alerts(StaffHome h) {
    final out = <Widget>[];
    void add(String key, String label, String entity) {
      final n = h.num0(key);
      if (n > 0) {
        out.add(_AlertChip(label: '$label $n', onTap: () {
          final e = StaffScope.of(context).session.entities[entity];
          if (e != null) _openSection(e);
        }));
      }
    }

    add('alerts_offers', 'عروض عليها ملاحظات', 'offers');
    add('alerts_ops', 'عمليات عليها ملاحظات', 'operations');
    add('shortages_pending', 'عجز بانتظار قرار', 'shortages');
    add('incidents_open', 'حوادث مفتوحة', 'incidents');
    add('trucks_incomplete', 'شاحنات ناقصة بيانات', 'trucks');
    add('drivers_incomplete', 'سائقين ناقصين بيانات', 'drivers');
    return out;
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Text(text, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: DzColors.accent)),
      );
}

class _DecisionTile extends StatelessWidget {
  const _DecisionTile({required this.icon, required this.label, required this.value, required this.color, required this.onTap});
  final IconData icon;
  final String label;
  final String value;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Card(
        child: InkWell(
          borderRadius: BorderRadius.circular(DzRadius.lg),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(DzSpace.md),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(icon, color: color),
              const SizedBox(height: 8),
              Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
              Text(label, style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted)),
            ]),
          ),
        ),
      );
}

class _AlertChip extends StatelessWidget {
  const _AlertChip({required this.label, required this.onTap});
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: DzColors.warning.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.error_outline, size: 16, color: DzColors.warning),
              const SizedBox(width: 6),
              Text(label, style: const TextStyle(color: DzColors.warning, fontWeight: FontWeight.w700, fontSize: 12)),
            ]),
          ),
        ),
      );
}

/// One reminder the server keeps for this employee (a follow-up on a lead, an
/// offer, a trip), tappable to the record it names.
class _ReminderTile extends StatelessWidget {
  const _ReminderTile({required this.activity});
  final Map<String, dynamic> activity;

  @override
  Widget build(BuildContext context) {
    final s = StaffScope.of(context).session;
    final refE = '${activity['ref_e'] ?? ''}';
    final refCode = '${activity['ref_code'] ?? ''}';
    final def = s.entities[refE];
    final when = '${activity['remind_at'] ?? ''}'.replaceAll('T', ' ');
    return Card(
      child: ListTile(
        leading: const Icon(Icons.alarm),
        title: Text('${activity['note'] ?? activity['kind'] ?? 'متابعة'}'),
        subtitle: Text([if (when.isNotEmpty) when.length > 16 ? when.substring(0, 16) : when, refCode].where((x) => x.isNotEmpty).join(' · ')),
        trailing: def == null ? null : const Icon(Icons.chevron_left),
        onTap: def == null
            ? null
            : () async {
                final api = StaffScope.of(context).api;
                final nav = Navigator.of(context);
                try {
                  final row = await api.row(refE, refCode);
                  await nav.push(MaterialPageRoute<void>(builder: (_) => EntityDetailScreen(entity: def, row: row)));
                } on AuthException catch (e) {
                  if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.messageAr)));
                }
              },
      ),
    );
  }
}
