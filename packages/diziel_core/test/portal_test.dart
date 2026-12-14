import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('portal home parses what diziel.app sends', () {
    final h = PortalHome({
      'kind': 'client',
      'perms': {'offers': true, 'accounts': false},
      'requests': [
        {'code': 'RQ-1', 'from_place': 'أ', 'to_place': 'ب', 'tons': 20, 'trucks_needed': 2, 'state': 'اختار من العروض', 'market': {'left': 2, 'offers': [{'id': 'Q1', 'price': 20600, 'can_choose': true}]}},
        {'code': 'RQ-2', 'from_place': 'ج', 'to_place': 'د', 'state': 'تم الاتفاق', 'market': {'left': 0, 'offers': []}},
      ],
      'shipments': [{'code': 'OP-1', 'client_ok': 'بانتظار موافقة العميل', 'can_decide': true, 'stage': 0}],
      'can_cancel': ['RQ-1'],
      'reports': [{'code': 'IC-1', 'type': 'تأخير', 'status': 'مفتوح'}],
    });
    expect(h.can('offers'), isTrue);
    expect(h.can('accounts'), isFalse);
    expect(h.needChoice.map((r) => r.code), ['RQ-1']);
    expect(h.needTruckOk.single.code, 'OP-1');
    expect(h.canCancel, {'RQ-1'});
    expect(h.reports.single.type, 'تأخير');
    expect(h.requests.first.offers.single.price, 20600);
  });

  test('mock portal: choosing an offer, approving the truck, cancelling and reporting', () async {
    final p = MockPortalService(latency: Duration.zero);
    var h = await p.home();
    expect(h.needChoice, isNotEmpty);
    await p.decideOffer('RQ-2026-0001', 'Q-1', accept: true, price: 20600);
    await p.decideTruck('OP-0001', ok: true);
    h = await p.home();
    expect(h.needChoice, isEmpty);
    expect(h.needTruckOk, isEmpty);
    final code = await p.report(type: 'تأخير', details: 'العربية متأخرة');
    await p.sendPayment(amount: 5000, method: 'إنستاباي', fileName: 'r.jpg', bytes: const [1, 2, 3]);
    h = await p.home();
    expect(h.reports.single.code, code);
    expect(h.paymentsSent.single.note, contains('5000'));
  });

  testWidgets('client decisions card lists offers and trucks waiting for the client', (tester) async {
    final h = (await tester.runAsync(() => MockPortalService(latency: Duration.zero).home()))!;
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: ListView(children: [ClientDecisionsCard(home: h, reload: () async {}), ClientServiceCard(home: h, reload: () async {})])),
      ),
    ));
    expect(find.text('محتاج قرارك'), findsOneWidget);
    expect(find.textContaining('عروض على طلبك'), findsOneWidget);
    expect(find.textContaining('وافق على العربية'), findsOneWidget);
    expect(find.text('ارفع صورة التحويل'), findsOneWidget);
    expect(find.text('بلّغ عن مشكلة'), findsOneWidget);
    expect(find.text('الغي طلب'), findsOneWidget);
  });
}
