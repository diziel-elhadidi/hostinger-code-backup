import '../widgets/ar_time.dart';
import 'package:flutter/material.dart';

import '../models/account.dart';
import '../theme/app_theme.dart';
import '../widgets/states.dart';

enum NotificationKind {
  order('طلبات', Icons.receipt_long, DzColors.blue),
  trip('رحلات', Icons.local_shipping, DzColors.ink),
  money('فلوس', Icons.payments_outlined, DzColors.success),
  document('مستندات', Icons.description_outlined, DzColors.warning),
  alert('تنبيه', Icons.warning_amber_rounded, DzColors.danger);

  const NotificationKind(this.labelAr, this.icon, this.color);
  final String labelAr;
  final IconData icon;
  final Color color;
}

class AppNotification {
  AppNotification({required this.title, required this.body, required this.kind, DateTime? at, this.read = false})
      : at = at ?? DateTime.now();

  final String title;
  final String body;
  final NotificationKind kind;
  final DateTime at;
  bool read;
}

/// آخر إشعار اتفتح بالضغط عليه من برّه التطبيق. القيمة هي `data.url` اللي
/// السيرفر بيبعتها (`fcm.js:66`) — مثال `/driver/` لإشعار نقلة جديدة.
///
/// الشاشة اللي بتستهلكها بتفضّيها بعد ما تفتح، عشان الضغط مرة واحدة مايفتحش
/// الشاشة مرتين.
class PushOpened {
  PushOpened._();
  static final url = ValueNotifier<String?>(null);
}

/// In-app notification center. Push delivery (FCM / APNs) feeds the same list
/// once the backend is connected; until then the mock seeds role-specific
/// examples and the app adds entries for the user's own actions.
class NotificationCenter extends ChangeNotifier {
  final _items = <AppNotification>[];

  List<AppNotification> get items => List.unmodifiable(_items);
  int get unread => _items.where((n) => !n.read).length;

  void add(AppNotification n) {
    _items.insert(0, n);
    notifyListeners();
  }

  void markRead(AppNotification n) {
    if (n.read) return;
    n.read = true;
    notifyListeners();
  }

  void markAllRead() {
    for (final n in _items) {
      n.read = true;
    }
    notifyListeners();
  }

  void seedFor(AppRole? role) {
    if (_items.isNotEmpty) return;
    final now = DateTime.now();
    final seeds = switch (role) {
      AppRole.client || AppRole.clientEmployee => [
          AppNotification(title: 'حسابك اتراجع', body: 'تقدر تبعت أول طلب نقل دلوقتي.', kind: NotificationKind.order, at: now.subtract(const Duration(hours: 3))),
          AppNotification(title: 'تذكير بالدفع', body: 'فاضل يومين على ميعاد دفع فاتورة رحلة القاهرة ← أسيوط.', kind: NotificationKind.money, at: now.subtract(const Duration(hours: 1))),
        ],
      AppRole.driver => [
          AppNotification(title: 'عرض شغل جديد', body: 'العاشر من رمضان ← الإسكندرية · 28 طن. عندك 10 دقايق ترد.', kind: NotificationKind.trip, at: now.subtract(const Duration(minutes: 20))),
          AppNotification(title: 'رخصتك قربت تنتهي', body: 'رخصة القيادة بتنتهي بعد 21 يوم. جدّدها عشان الشغل ما يقفش.', kind: NotificationKind.document, at: now.subtract(const Duration(days: 1))),
        ],
      AppRole.owner || AppRole.agent || AppRole.partnerEmployee => [
          AppNotification(title: 'طلب مستني تفاوضك', body: 'القاهرة ← أسيوط · سعر العميل 33,500 ج.م.', kind: NotificationKind.order, at: now.subtract(const Duration(minutes: 40))),
          AppNotification(title: 'رخصة مقطورة هتنتهي', body: 'مقطورة م ط ر 2019 رخصتها بتنتهي بعد 12 يوم.', kind: NotificationKind.document, at: now.subtract(const Duration(hours: 5))),
          AppNotification(title: 'اتصرفلك مستحق', body: '28,400 ج.م عن رحلة TRP-4CC972.', kind: NotificationKind.money, at: now.subtract(const Duration(days: 1))),
        ],
      _ => [
          AppNotification(title: 'رحلة مستنية موافقتك', body: '3 رحلات جاهزة للبدء محتاجة قرار.', kind: NotificationKind.trip, at: now.subtract(const Duration(minutes: 10))),
          AppNotification(title: 'تنبيه تتبع', body: 'عربية س ص ع 9104 التتبع اتقطع من 7 دقايق.', kind: NotificationKind.alert, at: now.subtract(const Duration(minutes: 7))),
        ],
    };
    _items.addAll(seeds);
  }
}

class NotificationsScope extends InheritedNotifier<NotificationCenter> {
  const NotificationsScope({super.key, required NotificationCenter center, required super.child}) : super(notifier: center);

  static NotificationCenter of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<NotificationsScope>()!.notifier!;
}

/// Bell with an unread badge for the top bar.
class NotificationBell extends StatelessWidget {
  const NotificationBell({super.key});

  @override
  Widget build(BuildContext context) {
    final center = NotificationsScope.of(context);
    return IconButton(
      tooltip: 'الإشعارات',
      onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen())),
      icon: Badge(
        isLabelVisible: center.unread > 0,
        backgroundColor: DzColors.danger,
        label: Text('${center.unread}'),
        child: const Icon(Icons.notifications_outlined),
      ),
    );
  }
}

class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});

  String _ago(DateTime t) {
    final d = DateTime.now().difference(t);
    if (d.inMinutes < 1) return 'الآن';
    return arAgo(d);
  }

  @override
  Widget build(BuildContext context) {
    final center = NotificationsScope.of(context);
    final items = center.items;
    return Scaffold(
      appBar: AppBar(
        title: const Text('الإشعارات'),
        actions: [
          if (center.unread > 0)
            TextButton(
              onPressed: center.markAllRead,
              child: const Text('علّم الكل كمقروء', style: TextStyle(color: Colors.white)),
            ),
        ],
      ),
      body: items.isEmpty
          ? const DzEmptyState(icon: Icons.notifications_none, title: 'مفيش إشعارات لسه', line: 'أول ما يحصل جديد على حسابك هيوصلك هنا.')
          : ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: items.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (context, i) {
                final n = items[i];
                return Card(
                  color: n.read ? null : DzColors.raised,
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: n.kind.color.withValues(alpha: 0.12),
                      child: Icon(n.kind.icon, color: n.kind.color),
                    ),
                    title: Text(n.title, style: TextStyle(fontWeight: n.read ? FontWeight.w500 : FontWeight.w800)),
                    subtitle: Text('${n.body}\n${_ago(n.at)}'),
                    isThreeLine: true,
                    onTap: () => center.markRead(n),
                  ),
                );
              },
            ),
    );
  }
}
