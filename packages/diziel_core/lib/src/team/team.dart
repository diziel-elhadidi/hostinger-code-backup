import '../models/account.dart';

/// Who owns a team. Clients, agents and owners can each add employees
/// (spec §3.1, §20; owner decision 27 Nov 2026).
enum EmployerKind {
  client('عميل'),
  owner('صاحب عربية'),
  agent('وكيل');

  const EmployerKind(this.labelAr);
  final String labelAr;

  /// The role an employee of this employer gets on their own account.
  AppRole get employeeRole => this == client ? AppRole.clientEmployee : AppRole.partnerEmployee;

  static EmployerKind? forRole(AppRole? role) => switch (role) {
        AppRole.client => client,
        AppRole.owner => owner,
        AppRole.agent => agent,
        _ => null,
      };
}

enum PermissionGroup {
  orders('الطلبات'),
  fleet('العربيات'),
  money('الفلوس'),
  tracking('التتبع'),
  team('الفريق');

  const PermissionGroup(this.labelAr);
  final String labelAr;
}

/// Independent permission keys. None implies another: orders never grant
/// money, and the reverse (spec §20.3).
enum TeamPermission {
  // Client side (spec §3.1).
  orderCreate('order.create', PermissionGroup.orders, 'ينشئ طلب باسم الشركة', {EmployerKind.client}),
  orderApproveQuote('order.approve_quote', PermissionGroup.orders, 'يوافق على السعر وعلى العربيات', {EmployerKind.client}),
  orderViewAll('order.view_all', PermissionGroup.orders, 'يشوف كل طلبات الشركة مش طلباته بس', {EmployerKind.client}),
  orderCancel('order.cancel', PermissionGroup.orders, 'يلغي طلب قبل التحميل', {EmployerKind.client}),
  financeView('finance.view', PermissionGroup.money, 'يشوف الحسابات والفواتير', {EmployerKind.client}),
  financePay('finance.pay', PermissionGroup.money, 'يسجّل دفعات ويرفع الإيصالات', {EmployerKind.client}),

  // Owner / agent side (spec §20.2).
  ordersView('orders.view', PermissionGroup.orders, 'يشوف العروض والرحلات', {EmployerKind.owner, EmployerKind.agent}),
  ordersAccept('orders.accept', PermissionGroup.orders, 'يقبل أو يرفض عروض الشغل', {EmployerKind.owner, EmployerKind.agent}),
  ordersManage('orders.manage', PermissionGroup.orders, 'يدير الرحلة: يرشّح ويبدّل السائق ويحدّث الحالة', {EmployerKind.owner, EmployerKind.agent}),
  fleetManage('fleet.manage', PermissionGroup.fleet, 'يضيف العربيات ومستنداتها ويربط ويفك السواقين', {EmployerKind.owner, EmployerKind.agent}),
  paymentsView('payments.view', PermissionGroup.money, 'يشوف المستحقات والكشوف', {EmployerKind.owner, EmployerKind.agent}),
  paymentsRequest('payments.request', PermissionGroup.money, 'يطلب صرف المستحق', {EmployerKind.owner, EmployerKind.agent}),
  paymentsManage('payments.manage', PermissionGroup.money, 'يأكد استلام الفلوس ويسجّل صرف للسواقين', {EmployerKind.owner, EmployerKind.agent}),

  // Everyone.
  trackingView('tracking.view', PermissionGroup.tracking, 'يتابع العربيات على الخريطة', {EmployerKind.client, EmployerKind.owner, EmployerKind.agent}),
  trackingShare('tracking.share', PermissionGroup.tracking, 'يبعت رابط التتبع للمستلم', {EmployerKind.client, EmployerKind.agent}),
  teamManage('team.manage', PermissionGroup.team, 'يضيف موظفين ويغيّر صلاحياتهم', {EmployerKind.client, EmployerKind.owner, EmployerKind.agent});

  const TeamPermission(this.key, this.group, this.labelAr, this.employers);

  final String key;
  final PermissionGroup group;
  final String labelAr;
  final Set<EmployerKind> employers;

  static List<TeamPermission> availableFor(EmployerKind kind) =>
      values.where((p) => p.employers.contains(kind)).toList();
}

/// Ready-made permission sets (spec §3.1 templates).
enum TeamTemplate {
  manager('مدير'),
  operations('مشرف تشغيل'),
  accountant('محاسب'),
  viewer('مشاهد');

  const TeamTemplate(this.labelAr);
  final String labelAr;

  Set<TeamPermission> permissionsFor(EmployerKind kind) {
    final available = TeamPermission.availableFor(kind).toSet();
    final picked = switch (this) {
      manager => available,
      operations => available.where((p) => p.group == PermissionGroup.orders || p.group == PermissionGroup.fleet || p.group == PermissionGroup.tracking).toSet(),
      accountant => available.where((p) => p.group == PermissionGroup.money).toSet(),
      viewer => {TeamPermission.trackingView, if (kind != EmployerKind.client) TeamPermission.ordersView},
    };
    return picked.intersection(available);
  }
}

enum MemberStatus {
  invited('مستني يقبل الدعوة'),
  active('شغال'),
  suspended('موقوف');

  const MemberStatus(this.labelAr);
  final String labelAr;
}

class TeamMember {
  const TeamMember({
    required this.id,
    required this.phone,
    required this.name,
    required this.jobTitle,
    required this.permissions,
    required this.status,
  });

  final String id;
  final String phone;
  final String name;
  final String jobTitle;
  final Set<TeamPermission> permissions;
  final MemberStatus status;

  TeamMember copyWith({Set<TeamPermission>? permissions, MemberStatus? status, String? jobTitle}) => TeamMember(
        id: id,
        phone: phone,
        name: name,
        jobTitle: jobTitle ?? this.jobTitle,
        permissions: permissions ?? this.permissions,
        status: status ?? this.status,
      );
}

/// One change to a team, kept for the audit trail (spec §3.1: every
/// permission change is recorded).
class TeamAuditEntry {
  const TeamAuditEntry({required this.at, required this.actorId, required this.memberId, required this.summaryAr});

  final DateTime at;
  final String actorId;
  final String memberId;
  final String summaryAr;
}
