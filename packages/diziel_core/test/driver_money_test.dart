import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  driverHomeTests();
  test('driver money parses custody and tips and carries no trip price', () {
    final m = DriverMoney({
      'trips': [
        {'code': 'OP-1', 'date': '2026-11-20', 'route': 'أ ← ب', 'status': 'تم التسليم', 'custody': 1500, 'tip_client': 100, 'tip_company': 50, 'tip_total': 150},
      ],
      'totals': {'custody': 1500, 'tip_client': 100, 'tip_company': 50, 'tip_total': 150},
      'note': 'العهدة جزء من حساب العربية',
    });
    expect(m.trips.single.custody, 1500);
    expect(m.tipTotal, 150);
    expect(m.custody, 1500);
  });

  testWidgets('money screen shows custody apart from tips', (tester) async {
    final services = DzServices(
      team: MockTeamRepository(auth: MockAuthRepository()),
      orders: MockOrderRepository(),
      tracking: MockTrackingService(),
      catalog: StaticCatalogService(const ['شاحنة']),
      driver: MockDriverService(latency: Duration.zero),
      portal: MockPortalService(latency: Duration.zero),
      agent: MockAgentService(latency: Duration.zero),
    );
    await tester.pumpWidget(MaterialApp(
      theme: DzTheme.light(),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: ServicesScope(services: services, child: const Scaffold(body: DriverMoneyScreen())),
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.text('العهدة'), findsOneWidget);
    expect(find.text('الإكراميات'), findsOneWidget);
    expect(find.text('عهدة (حساب العربية)'), findsOneWidget);
    expect(find.text('إكرامية من العميل'), findsOneWidget);
    expect(find.text('إكرامية من ديزل'), findsOneWidget);
  });
}

void driverHomeTests() {
  test('driver home parses document alerts and marks an old saved copy', () {
    final fresh = DriverHome.fromJson({
      'driver': {'name': 'سائق'},
      'compliance': [
        {'what': 'رخصة القيادة', 'exp': '2026-11-25', 'days': -3, 'level': 'expired'},
        {'what': 'تأمين العربية', 'exp': '2026-12-08', 'days': 10, 'level': 'soon'},
      ],
    });
    expect(fresh.compliance.length, 2);
    expect(fresh.compliance.first.expired, isTrue);
    expect(fresh.compliance.last.expired, isFalse);
    expect(fresh.isStale, isFalse);
    final old = DriverHome.fromJson({'driver': {'name': 'سائق'}}, savedAt: DateTime(2026, 11, 28, 9, 5));
    expect(old.isStale, isTrue);
    expect(old.compliance, isEmpty);
  });
}
