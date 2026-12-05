import '../auth/auth_repository.dart';
import '../auth/mock_auth_repository.dart';
import '../codes/entity_code.dart';
import '../validation/egypt.dart';
import 'team.dart';

/// Identifies whose team is being changed and who is changing it.
class TeamContext {
  const TeamContext({required this.employerId, required this.kind, required this.actorId, this.actorPermissions});

  final String employerId;
  final EmployerKind kind;
  final String actorId;

  /// Null when the actor is the employer themself (holds every permission).
  /// A member with team.manage can only grant permissions they already hold.
  final Set<TeamPermission>? actorPermissions;

  bool get isEmployer => actorPermissions == null;
}

/// Server contract for teams. The server enforces every rule here; the app
/// only mirrors them to explain refusals early.
abstract class TeamRepository {
  Future<List<TeamMember>> members(TeamContext ctx);

  Future<TeamMember> invite(TeamContext ctx, {required String phone, required String name, required String jobTitle, required Set<TeamPermission> permissions});

  Future<TeamMember> updatePermissions(TeamContext ctx, String memberId, Set<TeamPermission> permissions);

  /// Suspending takes effect at once: the member's sessions are closed.
  Future<TeamMember> setSuspended(TeamContext ctx, String memberId, bool suspended);

  Future<void> remove(TeamContext ctx, String memberId);

  Future<List<TeamAuditEntry>> audit(TeamContext ctx);
}

/// In-memory stand-in, development only (see [MockAuthRepository]).
class MockTeamRepository implements TeamRepository {
  MockTeamRepository({required this.auth, Duration latency = const Duration(milliseconds: 300)}) : _latency = latency;

  final MockAuthRepository auth;
  final Duration _latency;
  final _teams = <String, Map<String, TeamMember>>{};
  final _audit = <String, List<TeamAuditEntry>>{};

  Map<String, TeamMember> _team(TeamContext ctx) => _teams.putIfAbsent(ctx.employerId, () => {});

  void _log(TeamContext ctx, String memberId, String summary) => _audit
      .putIfAbsent(ctx.employerId, () => [])
      .add(TeamAuditEntry(at: DateTime.now(), actorId: ctx.actorId, memberId: memberId, summaryAr: summary));

  void _checkCanManage(TeamContext ctx) {
    if (!ctx.isEmployer && !ctx.actorPermissions!.contains(TeamPermission.teamManage)) {
      throw const AuthException('ما عندكش صلاحية تدير الفريق');
    }
  }

  void _checkGrant(TeamContext ctx, Set<TeamPermission> permissions) {
    final allowed = TeamPermission.availableFor(ctx.kind).toSet();
    if (!allowed.containsAll(permissions)) {
      throw const AuthException('في صلاحية مش متاحة للنوع ده من الحسابات');
    }
    if (!ctx.isEmployer && !ctx.actorPermissions!.containsAll(permissions)) {
      throw const AuthException('ما تقدرش تدّي صلاحية إنت نفسك ما عندكش');
    }
  }

  TeamMember _get(TeamContext ctx, String memberId) =>
      _team(ctx)[memberId] ?? (throw const AuthException('الموظف ده مش موجود'));

  @override
  Future<List<TeamMember>> members(TeamContext ctx) async {
    await Future<void>.delayed(_latency);
    return _team(ctx).values.toList();
  }

  @override
  Future<TeamMember> invite(TeamContext ctx,
      {required String phone, required String name, required String jobTitle, required Set<TeamPermission> permissions}) async {
    await Future<void>.delayed(_latency);
    _checkCanManage(ctx);
    _checkGrant(ctx, permissions);
    final p = normalizeEgyptMobile(phone) ?? (throw const AuthException('رقم الموبايل مش صحيح'));
    if (_team(ctx).values.any((m) => m.phone == p)) {
      throw const AuthException('الرقم ده موجود في الفريق بالفعل');
    }
    final member = TeamMember(
      id: EntityCode.generate(EntityPrefix.rep),
      phone: p,
      name: name.trim(),
      jobTitle: jobTitle.trim(),
      permissions: permissions,
      status: MemberStatus.invited,
    );
    _team(ctx)[member.id] = member;
    auth.grantEmployeeRole(p, ctx.kind.employeeRole);
    _log(ctx, member.id, 'دعوة ${member.name} بـ ${permissions.length} صلاحية');
    return member;
  }

  @override
  Future<TeamMember> updatePermissions(TeamContext ctx, String memberId, Set<TeamPermission> permissions) async {
    await Future<void>.delayed(_latency);
    _checkCanManage(ctx);
    _checkGrant(ctx, permissions);
    final updated = _get(ctx, memberId).copyWith(permissions: permissions);
    _team(ctx)[memberId] = updated;
    _log(ctx, memberId, 'تعديل صلاحيات ${updated.name} إلى ${permissions.length} صلاحية');
    return updated;
  }

  @override
  Future<TeamMember> setSuspended(TeamContext ctx, String memberId, bool suspended) async {
    await Future<void>.delayed(_latency);
    _checkCanManage(ctx);
    final updated = _get(ctx, memberId).copyWith(status: suspended ? MemberStatus.suspended : MemberStatus.active);
    _team(ctx)[memberId] = updated;
    _log(ctx, memberId, suspended ? 'إيقاف ${updated.name}' : 'إعادة تشغيل ${updated.name}');
    return updated;
  }

  @override
  Future<void> remove(TeamContext ctx, String memberId) async {
    await Future<void>.delayed(_latency);
    _checkCanManage(ctx);
    final member = _get(ctx, memberId);
    _team(ctx).remove(memberId);
    auth.revokeEmployeeRole(member.phone, ctx.kind.employeeRole);
    // Past actions stay recorded under the member's name (spec §13.1).
    _log(ctx, memberId, 'شيل ${member.name} من الفريق');
  }

  @override
  Future<List<TeamAuditEntry>> audit(TeamContext ctx) async {
    await Future<void>.delayed(_latency);
    return List.unmodifiable(_audit[ctx.employerId] ?? const []);
  }
}
