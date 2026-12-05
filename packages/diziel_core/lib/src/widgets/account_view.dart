import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../auth/auth_controller.dart';
import '../models/account.dart';
import '../team/team.dart';
import '../team/team_screen.dart';
import 'common.dart';

/// Account tab shared by all apps: name, phone, roles with their review
/// status, the personal referral code, and sign-out.
class AccountView extends StatelessWidget {
  const AccountView({super.key, this.showReferral = true});

  final bool showReferral;

  @override
  Widget build(BuildContext context) {
    final auth = AuthScope.of(context);
    final account = auth.account!;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: ListTile(
            leading: const CircleAvatar(child: Icon(Icons.person)),
            title: Text(account.name),
            subtitle: Text(account.phone, textDirection: TextDirection.ltr, textAlign: TextAlign.end),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Column(
            children: [
              const ListTile(title: Text('أدوارك في التطبيق ده')),
              for (final e in auth.availableRoles.entries)
                ListTile(title: Text(e.key.labelAr), trailing: RoleStatusBadge(e.value)),
            ],
          ),
        ),
        if (EmployerKind.forRole(auth.activeRole) case final kind?) ...[
          const SizedBox(height: 12),
          Card(
            child: ListTile(
              leading: const Icon(Icons.groups_outlined),
              title: const Text('الموظفين والصلاحيات'),
              subtitle: Text(auth.availableRoles[auth.activeRole] == RoleStatus.active
                  ? 'ضيف موظفين تابعين ليك واختار صلاحياتهم'
                  : 'تتفعل بعد اعتماد حسابك'),
              trailing: const Icon(Icons.chevron_right),
              enabled: auth.availableRoles[auth.activeRole] == RoleStatus.active,
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => TeamScreen(kind: kind))),
            ),
          ),
        ],
        if (showReferral) ...[
          const SizedBox(height: 12),
          Card(
            child: ListTile(
              title: const Text('كود الإحالة بتاعك'),
              subtitle: CodeText(account.referralCode, style: Theme.of(context).textTheme.titleMedium),
              trailing: IconButton(
                tooltip: 'نسخ الكود',
                icon: const Icon(Icons.copy),
                onPressed: () {
                  Clipboard.setData(ClipboardData(text: account.referralCode));
                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اتنسخ الكود')));
                },
              ),
            ),
          ),
        ],
        const SizedBox(height: 24),
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.delete_outline),
          title: const Text('حذف الحساب'),
          subtitle: const Text('بيفتح صفحة طلب حذف الحساب والبيانات في المتصفح.'),
          trailing: const Icon(Icons.open_in_new, size: 18),
          onTap: () async {
            final ok = await launchUrl(Uri.parse('https://diziel.app/account-deletion/'), mode: LaunchMode.externalApplication).catchError((_) => false);
            if (!ok && context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('مقدرناش نفتح الصفحة. افتح diziel.app/account-deletion من المتصفح.')));
            }
          },
        ),
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: auth.logout,
          icon: const Icon(Icons.logout),
          label: const Text('خروج'),
        ),
      ],
    );
  }
}
