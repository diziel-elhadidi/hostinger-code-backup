/// Roles on one identity (spec §3, §19). Staff roles live on separate staff
/// accounts only (spec §51.4).
enum AppRole {
  client('عميل'),
  clientEmployee('موظف عند عميل'),
  driver('سائق'),
  owner('صاحب عربية'),
  agent('وكيل'),

  /// An agent acting as a client of his own: the same login, the client's routes on his client party.
  agentClient('وكيل كعميل'),
  partnerEmployee('موظف عند شريك'),
  rep('مندوب'),
  ops('مسؤول تشغيل'),
  admin('أدمن');

  const AppRole(this.labelAr);
  final String labelAr;

  bool get isStaff => this == rep || this == ops || this == admin;
}

enum RoleStatus {
  pendingReview('قيد المراجعة'),
  active('مفعّل'),
  suspended('موقوف');

  const RoleStatus(this.labelAr);
  final String labelAr;
}

/// The three apps. Each one shows only the roles it serves.
enum AppSurface {
  client({AppRole.client, AppRole.clientEmployee}),
  provider({AppRole.driver, AppRole.owner, AppRole.agent, AppRole.agentClient, AppRole.partnerEmployee}),
  staff({AppRole.rep, AppRole.ops, AppRole.admin});

  const AppSurface(this.roles);
  final Set<AppRole> roles;
}

class UserAccount {
  const UserAccount({
    required this.id,
    required this.phone,
    required this.name,
    required this.roles,
    required this.referralCode,
    this.isStaff = false,
  });

  final String id;

  /// E.164, e.g. `+201012345678`.
  final String phone;
  final String name;
  final Map<AppRole, RoleStatus> roles;

  /// Personal referral code, one per identity (spec §53.2).
  final String referralCode;
  final bool isStaff;

  Map<AppRole, RoleStatus> rolesFor(AppSurface surface) =>
      {for (final e in roles.entries) if (surface.roles.contains(e.key)) e.key: e.value};

  UserAccount copyWith({Map<AppRole, RoleStatus>? roles}) => UserAccount(
        id: id,
        phone: phone,
        name: name,
        roles: roles ?? this.roles,
        referralCode: referralCode,
        isStaff: isStaff,
      );
}
