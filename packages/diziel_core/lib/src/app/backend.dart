import '../api/api_client.dart';
import '../api/http_auth_repository.dart';
import '../api/http_order_repository.dart';
import '../api/agent_service.dart';
import '../api/http_services.dart';
import '../driver/driver_service.dart';
import '../api/portal_service.dart';
import '../auth/auth_repository.dart';
import '../auth/mock_auth_repository.dart';
import '../orders/order_repository.dart';
import '../team/team.dart';
import '../team/team_repository.dart';
import '../tracking/tracking.dart';
import '../vehicles/vehicle_catalog.dart';
import 'services.dart';

/// Server the apps talk to, set at build time:
/// `flutter build apk --dart-define=DIZIEL_API=https://dashboard.diziel.app`.
/// Empty means the in-memory mock (development only, never in release).
const dizielApi = String.fromEnvironment('DIZIEL_API');

class Backend {
  const Backend(this.auth, this.services);

  final AuthRepository auth;
  final DzServices services;
}

/// [trackingPath] is the API page holding the user's shipments
/// (`portal/home` for clients and suppliers, `driver/home` for drivers).
/// [area] is the server's app area (`X-App-Area`): client, supplier or staff.
Backend makeBackend({String trackingPath = 'portal/home', String area = 'client'}) {
  if (dizielApi.isEmpty) {
    final auth = MockAuthRepository();
    return Backend(
      auth,
      DzServices(
        team: MockTeamRepository(auth: auth),
        orders: MockOrderRepository(),
        tracking: MockTrackingService(),
        catalog: StaticCatalogService([for (final v in vehicleCatalog) v.nameAr]),
        driver: MockDriverService(),
        portal: MockPortalService(),
        // Development only: tool/build.sh refuses to build without an API base,
        // so this branch cannot end up in a built app.
        agent: MockAgentService(),
      ),
    );
  }
  // نسخة الويب على نفس الموقع: same-origin = نفس عنوان الصفحة، فالكوكي والطلبات من غير CORS
  final api = ApiClient(baseUrl: dizielApi == 'same-origin' ? Uri.base.origin : dizielApi, area: area);
  return Backend(
    HttpAuthRepository(api),
    DzServices(
      team: const _WebOnlyTeamRepository(),
      orders: HttpOrderRepository(api),
      tracking: HttpTrackingService(api, path: trackingPath),
      catalog: HttpCatalogService(api),
      driver: HttpDriverService(api),
      portal: HttpPortalService(api),
      agent: HttpAgentService(api),
    ),
  );
}

/// Employees are managed from "حسابي" on diziel.app for now; the app screen
/// explains that instead of showing made-up data.
class _WebOnlyTeamRepository implements TeamRepository {
  const _WebOnlyTeamRepository();

  static const _msg = 'إضافة الموظفين حالياً من صفحة "حسابي" على موقع diziel.app';

  @override
  Future<List<TeamMember>> members(TeamContext ctx) async => const [];

  @override
  Future<TeamMember> invite(TeamContext ctx, {required String phone, required String name, required String jobTitle, required Set<TeamPermission> permissions}) =>
      throw const AuthException(_msg);

  @override
  Future<TeamMember> updatePermissions(TeamContext ctx, String memberId, Set<TeamPermission> permissions) => throw const AuthException(_msg);

  @override
  Future<TeamMember> setSuspended(TeamContext ctx, String memberId, bool suspended) => throw const AuthException(_msg);

  @override
  Future<void> remove(TeamContext ctx, String memberId) => throw const AuthException(_msg);

  @override
  Future<List<TeamAuditEntry>> audit(TeamContext ctx) async => const [];
}
