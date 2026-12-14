import 'package:diziel_core/diziel_core.dart';
import 'package:diziel_core/src/auth/dev_seed.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider_app/main.dart';

void main() {
  testWidgets('owner signs in and sees the provider home', (tester) async {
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
    // الشاشة بتظهر بعد السبلاش (٢.٢ ثانية)
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
    await tester.enterText(find.byType(TextField).at(0), '01000000003');
    await tester.enterText(find.byType(TextField).at(1), devSeedPasswordFor('+201000000003'));
    await tester.tap(find.text('دخول'));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    expect(tester.takeException(), isNull);
    expect(find.text('أسطولك'), findsOneWidget);
  });
}
