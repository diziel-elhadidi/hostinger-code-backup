import '../codes/entity_code.dart';
import '../models/account.dart';

/// Development-only test accounts for [MockAuthRepository]. Never used in
/// release builds, and none of these exist on any real server.
class DevSeedAccount {
  const DevSeedAccount(this.account, this.password);
  final UserAccount account;
  final String password;
}

String devSeedPasswordFor(String phone) =>
    devSeedAccounts.firstWhere((s) => s.account.phone == phone).password;

final devSeedAccounts = <DevSeedAccount>[
  // Staff accounts are separate from customer accounts (spec §51.4).
  DevSeedAccount(
    UserAccount(
      id: EntityCode.generate(EntityPrefix.rep),
      phone: '+201000000001',
      name: 'أدمن تجريبي',
      roles: const {AppRole.admin: RoleStatus.active},
      referralCode: EntityCode.generate(EntityPrefix.ref),
      isStaff: true,
    ),
    'dz-dev-admin-7Kq4',
  ),
  DevSeedAccount(
    UserAccount(
      id: EntityCode.generate(EntityPrefix.rep),
      phone: '+201000000002',
      name: 'مسؤول تشغيل تجريبي',
      roles: const {AppRole.ops: RoleStatus.active},
      referralCode: EntityCode.generate(EntityPrefix.ref),
      isStaff: true,
    ),
    'dz-dev-ops-9Mp2',
  ),
  // One identity with two roles: signs in to both the client and provider apps (spec §53.3).
  DevSeedAccount(
    UserAccount(
      id: EntityCode.generate(EntityPrefix.own),
      phone: '+201000000003',
      name: 'مالك وعميل تجريبي',
      roles: const {
        AppRole.owner: RoleStatus.active,
        AppRole.driver: RoleStatus.active,
        AppRole.client: RoleStatus.active,
      },
      referralCode: EntityCode.generate(EntityPrefix.ref),
    ),
    'dz-dev-owner-4Tx8',
  ),
  // An agent who may also order transport for himself (role switch).
  DevSeedAccount(
    UserAccount(
      id: EntityCode.generate(EntityPrefix.agt),
      phone: '+201000000004',
      name: 'وكيل تجريبي',
      roles: const {AppRole.agent: RoleStatus.active, AppRole.agentClient: RoleStatus.active},
      referralCode: EntityCode.generate(EntityPrefix.ref),
    ),
    'dz-dev-agent-5Rn6',
  ),
];
