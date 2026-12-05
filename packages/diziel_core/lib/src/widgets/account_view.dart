import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../auth/auth_controller.dart';
import '../auth/auth_repository.dart';
import '../models/account.dart';
import '../team/team.dart';
import '../team/team_screen.dart';
import '../theme/app_theme.dart';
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
        const _DeleteAccountTile(),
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


/// Deletes the account for real: confirmation, then the server call, then sign-out.
/// If the server refuses or the endpoint is not there, nothing is promised to the user.
class _DeleteAccountTile extends StatefulWidget {
  const _DeleteAccountTile();

  @override
  State<_DeleteAccountTile> createState() => _DeleteAccountTileState();
}

class _DeleteAccountTileState extends State<_DeleteAccountTile> {
  bool _busy = false;

  Future<void> _confirm() async {
    final auth = AuthScope.of(context);
    final messenger = ScaffoldMessenger.of(context);
    var understood = false;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialog) => AlertDialog(
          title: const Text('حذف الحساب'),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('ده بيمسح حسابك وبياناتك من ديزل نهائي ومش ممكن ترجع فيه. لو عندك عمليات أو مستحقات مفتوحة، كلّم ديزل الأول.'),
            const SizedBox(height: 12),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              value: understood,
              onChanged: (v) => setDialog(() => understood = v ?? false),
              title: const Text('فاهم إن الحذف نهائي'),
              controlAffinity: ListTileControlAffinity.leading,
            ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('إلغاء')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: DzColors.dangerFill),
              onPressed: understood ? () => Navigator.pop(context, true) : null,
              child: const Text('احذف الحساب'),
            ),
          ],
        ),
      ),
    );
    if (yes != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await auth.repository.deleteAccount();
      if (!mounted) return;
      messenger.showSnackBar(const SnackBar(content: Text('اتحذف الحساب.')));
      await auth.logout();
    } on AuthException catch (e) {
      if (mounted) messenger.showSnackBar(SnackBar(content: Text(e.messageAr.isEmpty ? 'تعذر تنفيذ الحذف، حاول تاني بعد شوية' : e.messageAr)));
    } catch (_) {
      if (mounted) messenger.showSnackBar(const SnackBar(content: Text('تعذر تنفيذ الحذف، حاول تاني بعد شوية')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => ListTile(
        contentPadding: EdgeInsets.zero,
        leading: const Icon(Icons.delete_outline, color: DzColors.danger),
        title: const Text('حذف الحساب'),
        subtitle: const Text('بيمسح حسابك وبياناتك من ديزل نهائي.'),
        trailing: _busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.chevron_left),
        onTap: _busy ? null : _confirm,
      );
}
