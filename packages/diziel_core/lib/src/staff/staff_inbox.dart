import 'package:flutter/material.dart';

import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/ar_time.dart';
import '../widgets/states.dart';
import 'staff_api.dart';
import 'staff_screens.dart';
import 'staff_tasks.dart';

/// The bell in the staff top bar: the server's unread count, and the inbox
/// behind it. Same notifications the staff system shows on the web.
class StaffBell extends StatefulWidget {
  const StaffBell({super.key});

  @override
  State<StaffBell> createState() => _StaffBellState();
}

class _StaffBellState extends State<StaffBell> {
  int _unread = 0;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _load();
  }

  Future<void> _load() async {
    try {
      final n = await StaffScope.of(context).api.unread();
      if (mounted) setState(() => _unread = n);
    } catch (_) {
      // A count that did not load is not worth an error on the top bar.
    }
  }

  @override
  Widget build(BuildContext context) => IconButton(
        tooltip: 'الإشعارات',
        icon: Badge(
          isLabelVisible: _unread > 0,
          label: Text(_unread > 99 ? '99+' : '$_unread'),
          child: const Icon(Icons.notifications_none),
        ),
        onPressed: () async {
          await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const StaffInboxScreen()));
          await _load();
        },
      );
}

/// كل الإشعارات: newest first, unread in brand colour, tap opens what the
/// notification is about (the task, the offer, the truck ...).
class StaffInboxScreen extends StatefulWidget {
  const StaffInboxScreen({super.key});

  @override
  State<StaffInboxScreen> createState() => _StaffInboxScreenState();
}

class _StaffInboxScreenState extends State<StaffInboxScreen> {
  Future<StaffInbox>? _future;
  bool _unreadOnly = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _future ??= _load();
  }

  Future<StaffInbox> _load() => StaffScope.of(context).api.inbox(unreadOnly: _unreadOnly);

  Future<void> _reload() async {
    setState(() => _future = _load());
    await _future!.catchError((_) => const StaffInbox(unread: 0, items: []));
  }

  /// Where a notification points: the row it names, else the section in its link.
  Future<void> _open(StaffNotification n) async {
    final scope = StaffScope.of(context);
    var entity = n.refType;
    var code = n.refCode;
    if (entity == null) {
      final m = RegExp(r'/staff/#/([a-z_]+)(?:/([^/?]+))?').firstMatch(n.url);
      entity = m?.group(1);
      code = m?.group(2);
    }
    final def = entity == null ? null : scope.session.entities[entity];
    try {
      if (!n.read) {
        await scope.api.markRead(id: n.id);
      }
      if (!mounted) return;
      if (def == null) {
        await _reload();
        return;
      }
      if (code == null || code.isEmpty) {
        await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EntityListScreen(entity: def)));
      } else {
        final row = await scope.api.row(entity!, code);
        if (!mounted) return;
        await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EntityDetailScreen(entity: def, row: row)));
      }
      await _reload();
    } on AuthException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.messageAr)));
      await _reload();
    }
  }

  Future<void> _readAll() async {
    try {
      await StaffScope.of(context).api.markRead(all: true);
      await _reload();
    } on AuthException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.messageAr)));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('الإشعارات'),
        actions: [
          TextButton(onPressed: _readAll, child: const Text('الكل مقروء')),
          const SizedBox(width: 8),
        ],
      ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
          child: Row(children: [
            ChoiceChip(
              label: const Text('الكل'),
              selected: !_unreadOnly,
              onSelected: (_) {
                setState(() {
                  _unreadOnly = false;
                  _future = _load();
                });
              },
            ),
            const SizedBox(width: 8),
            ChoiceChip(
              label: const Text('غير مقروء'),
              selected: _unreadOnly,
              onSelected: (_) {
                setState(() {
                  _unreadOnly = true;
                  _future = _load();
                });
              },
            ),
          ]),
        ),
        Expanded(
          child: FutureBuilder<StaffInbox>(
            future: _future,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
              if (snap.hasError) return ListView(children: [DzErrorRetry(message: staffError(snap.error!), onRetry: _reload)]);
              final box = snap.data!;
              if (box.items.isEmpty) {
                return ListView(children: const [
                  DzEmptyState(icon: Icons.notifications_off_outlined, title: 'مفيش إشعارات', line: 'أول ما يحصل حاجة تخصك هتلاقيها هنا.'),
                ]);
              }
              return RefreshIndicator(
                onRefresh: _reload,
                child: ListView.separated(
                  itemCount: box.items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, i) {
                    final n = box.items[i];
                    return ListTile(
                      onTap: () => _open(n),
                      leading: Icon(
                        n.read ? Icons.mark_email_read_outlined : Icons.circle,
                        size: n.read ? 22 : 12,
                        color: n.read ? DzColors.muted : DzColors.accent,
                      ),
                      title: Text(n.title, style: TextStyle(fontWeight: n.read ? FontWeight.w600 : FontWeight.w900, fontSize: 15)),
                      subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        if (n.body.isNotEmpty) Text(n.body, maxLines: 2, overflow: TextOverflow.ellipsis),
                        if (n.at != null)
                          Text(arAgo(DateTime.now().difference(n.at!.toLocal())), style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted)),
                      ]),
                    );
                  },
                ),
              );
            },
          ),
        ),
      ]),
    );
  }
}
