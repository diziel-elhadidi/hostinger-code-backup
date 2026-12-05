import 'package:diziel_core/diziel_core.dart';
import 'package:diziel_core/src/auth/dev_seed.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late MockAuthRepository auth;
  late MockTeamRepository team;
  const owner = TeamContext(employerId: 'OWN-1', kind: EmployerKind.owner, actorId: 'OWN-1');

  setUp(() {
    auth = MockAuthRepository(latency: Duration.zero);
    team = MockTeamRepository(auth: auth, latency: Duration.zero);
  });

  test('templates only use permissions available to the employer kind', () {
    for (final kind in EmployerKind.values) {
      for (final t in TeamTemplate.values) {
        expect(TeamPermission.availableFor(kind).toSet().containsAll(t.permissionsFor(kind)), isTrue);
      }
    }
    expect(TeamTemplate.accountant.permissionsFor(EmployerKind.client), contains(TeamPermission.financePay));
    expect(TeamTemplate.accountant.permissionsFor(EmployerKind.owner), isNot(contains(TeamPermission.ordersAccept)));
  });

  test('owner invites an existing user, who gets the employee role in the provider app', () async {
    await team.invite(owner,
        phone: '01000000003', name: 'محاسب', jobTitle: 'محاسب', permissions: {TeamPermission.paymentsView});
    final account = await auth.login('01000000003', devSeedPasswordFor('+201000000003'), AppSurface.provider);
    expect(account.roles[AppRole.partnerEmployee], RoleStatus.active);
    expect((await team.audit(owner)).single.summaryAr, contains('دعوة'));
  });

  test('client permissions cannot be granted on an owner team', () async {
    await expectLater(
      team.invite(owner, phone: '01011111111', name: 'موظف', jobTitle: '', permissions: {TeamPermission.orderCreate}),
      throwsA(isA<AuthException>()),
    );
  });

  test('a member manager cannot grant what they do not hold', () async {
    const manager = TeamContext(
      employerId: 'OWN-1',
      kind: EmployerKind.owner,
      actorId: 'EMP-1',
      actorPermissions: {TeamPermission.teamManage, TeamPermission.ordersView},
    );
    await team.invite(manager, phone: '01022222222', name: 'مشاهد', jobTitle: '', permissions: {TeamPermission.ordersView});
    await expectLater(
      team.invite(manager, phone: '01033333333', name: 'محاسب', jobTitle: '', permissions: {TeamPermission.paymentsManage}),
      throwsA(isA<AuthException>()),
    );
  });

  test('removing a member revokes the employee role', () async {
    final m = await team.invite(owner,
        phone: '01000000003', name: 'محاسب', jobTitle: '', permissions: {TeamPermission.paymentsView});
    await team.remove(owner, m.id);
    final account = await auth.login('01000000003', devSeedPasswordFor('+201000000003'), AppSurface.provider);
    expect(account.roles.containsKey(AppRole.partnerEmployee), isFalse);
    expect(await team.members(owner), isEmpty);
  });
}
