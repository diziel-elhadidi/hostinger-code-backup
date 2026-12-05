import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider_app/main.dart';

void main() {
  testWidgets('starts on the login screen with sign-up', (tester) async {
    final auth = MockAuthRepository(latency: Duration.zero);
    await tester.pumpWidget(DizielApp(
      title: 'ديزل: شريك النقل',
      surface: AppSurface.provider,
      repository: auth,
      services: DzServices(
        team: MockTeamRepository(auth: auth, latency: Duration.zero),
        orders: MockOrderRepository(latency: Duration.zero),
        tracking: MockTrackingService(),
        catalog: const StaticCatalogService(['تريلا فرش']),
        driver: MockDriverService(latency: Duration.zero),
        portal: MockPortalService(latency: Duration.zero),
      ),
      home: (_) => const ProviderHome(),
    ));
    expect(find.text('دخول'), findsOneWidget);
    expect(find.text('حساب جديد'), findsOneWidget);
    expect(Directionality.of(tester.element(find.text('دخول'))), TextDirection.rtl);
  });
}
