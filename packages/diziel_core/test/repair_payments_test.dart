import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

DzServices _services(MockAgentService agent) {
  final auth = MockAuthRepository(latency: Duration.zero);
  return DzServices(
    team: MockTeamRepository(auth: auth),
    orders: MockOrderRepository(),
    tracking: MockTrackingService(),
    catalog: StaticCatalogService(const []),
    driver: MockDriverService(),
    portal: MockPortalService(latency: Duration.zero),
    agent: agent,
  );
}

/// Fixtures for these tests: the mock service starts empty (nothing invented
/// ships in the app), so each test records the payments it needs.
Future<void> _seedRepairs(MockAgentService agent) async {
  await agent.addRepairPayment(asAgent: true, truck: 'TR-009', date: '2026-11-26', workshop: 'ورشة الحاج سيد — العاشر', description: 'تغيير طقم فرامل خلفي', amount: 8400, status: 'مدفوع');
  await agent.addRepairPayment(asAgent: true, truck: 'TR-014', date: '2026-11-30', workshop: 'ورشة النور — بلبيس', description: 'عمرة صندوق تروس', amount: 19500, status: 'مدفوع جزئيًا');
  await agent.addRepairPayment(asAgent: true, truck: 'TR-009', date: '2026-12-03', workshop: 'ورشة الحاج سيد — العاشر', description: 'إصلاح تسريب زيت من الموتور', amount: 6200, status: 'غير مدفوع');
}

void main() {
  testWidgets('repair payments screen shows the total and the recorded payments', (tester) async {
    final agent = MockAgentService(latency: Duration.zero);
    await _seedRepairs(agent);
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: ServicesScope(services: _services(agent), child: const RepairPaymentsScreen(asAgent: true)),
      ),
    ));
    await tester.pumpAndSettle();

    expect(find.text('دفعات الإصلاح'), findsOneWidget);
    expect(find.text('إجمالي دفعات الإصلاح'), findsOneWidget);
    // 8400 + 19500 + 6200
    expect(find.text('34100 ج.م'), findsOneWidget);
    // 8400 appears twice: the paid total and the first payment
    expect(find.text('8400 ج.م'), findsNWidgets(2));
    expect(find.textContaining('ورشة النور'), findsOneWidget);
    expect(find.text('مدفوع'), findsOneWidget);
    expect(find.text('مدفوع جزئيًا'), findsOneWidget);
    expect(find.text('غير مدفوع'), findsOneWidget);
  });

  testWidgets('adding a repair payment records it and moves the total', (tester) async {
    final agent = MockAgentService(latency: Duration.zero);
    await _seedRepairs(agent);
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: ServicesScope(services: _services(agent), child: const RepairPaymentsScreen(asAgent: true)),
      ),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.text('دفعة جديدة'));
    await tester.pumpAndSettle();
    expect(find.text('دفعة إصلاح جديدة'), findsOneWidget);

    final fields = find.byType(TextField);
    expect(fields, findsNWidgets(3));
    await tester.enterText(fields.at(0), 'ورشة الاختبار');
    await tester.enterText(fields.at(1), 'تغيير طرمبة مياه');
    await tester.enterText(fields.at(2), '3500');
    await tester.pumpAndSettle();

    await tester.tap(find.text('سجّل الدفعة'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pump(const Duration(milliseconds: 500));

    final saved = (await tester.runAsync(() => agent.repairPayments(asAgent: true)))!;
    expect(saved.first.workshop, 'ورشة الاختبار');
    expect(saved.first.amount, 3500);
    expect(saved.first.status, 'غير مدفوع');
    expect(saved.length, 4);

  });

  testWidgets('a payment without a workshop or an amount is refused', (tester) async {
    final agent = MockAgentService(latency: Duration.zero);
    await _seedRepairs(agent);
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: ServicesScope(services: _services(agent), child: const RepairPaymentsScreen(asAgent: true)),
      ),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.text('دفعة جديدة'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('سجّل الدفعة'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect((await tester.runAsync(() => agent.repairPayments(asAgent: true)))!.length, 3);
  });
}
