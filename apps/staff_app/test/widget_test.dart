import 'dart:convert';

import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

const _utf8 = {'content-type': 'application/json; charset=utf-8'};

/// A fake diziel.app staff server: one sales representative with two leads.
StaffApi fakeServer(List<http.Request> seen, {bool need2fa = false}) {
  final meta = {
    'app': 'staff',
    'roles': {'sales': 'سيلز'},
    'user': {'username': 'rep1', 'name': 'مندوب تجربة', 'role': 'sales', 'role_name': 'سيلز'},
    'entities': {
      'leads': {
        'title': 'العملاء المحتملون (CRM)',
        'groups': {'more': 'بيانات إضافية'},
        'hiddenGroups': ['more'],
        'badge_status': {'جديدة': '#D9D9D9', 'تم التواصل': '#BDD7EE'},
        'can': {'create': true, 'update': true, 'del': false},
        'fields': [
          {'k': 'code', 'l': 'الكود', 't': 'text', 'auto': true, 'editable': false},
          {'k': 'name', 'l': 'اسم الشركة', 't': 'text', 'req': true},
          {'k': 'phone', 'l': 'الموبايل', 't': 'text'},
          {'k': 'stage', 'l': 'المرحلة', 't': 'select', 'opts': ['جديدة', 'تم التواصل']},
        ],
      },
    },
  };
  var codeOk = !need2fa;
  return StaffApi(
    ApiClient(
      baseUrl: 'https://example.test',
      area: 'staff',
      client: MockClient((req) async {
        seen.add(req);
        final p = req.url.path;
        if (p.endsWith('/login')) {
          final b = jsonDecode(req.body) as Map;
          if (!codeOk && b['otp'] == null) return http.Response(jsonEncode({'error': 'محتاج كود', 'need2fa': true}), 401, headers: _utf8);
          codeOk = true;
          return http.Response('{"ok":true}', 200, headers: {'set-cookie': 'sid=s1; Path=/; HttpOnly'});
        }
        if (p.endsWith('/meta')) return http.Response(jsonEncode(meta), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        if (p.endsWith('/leads')) {
          return http.Response(
              jsonEncode([
                {'code': 'L-1', 'name': 'شركة الأمل', 'phone': '01000000001', 'stage': 'جديدة'},
                {'code': 'L-2', 'name': 'مصنع النور', 'phone': '01000000002', 'stage': 'تم التواصل'},
              ]),
              200,
              headers: {'content-type': 'application/json; charset=utf-8'});
        }
        if (p.endsWith('/activities/mine')) return http.Response('[]', 200);
        return http.Response('{"error":"مسار غير موجود"}', 404, headers: _utf8);
      }),
    ),
    geo: _NoGeo(),
  );
}

class _NoGeo extends GeoStamp {
  bool? answer;
  @override
  Future<bool?> consent() async => answer;
  @override
  Future<void> setConsent(bool yes) async => answer = yes;
  @override
  Future<Map<String, String>> header() async => {'X-Geo': 'none:test'};
}

/// Spinners animate forever, so pump a fixed time instead of waiting to settle.
Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 20; i++) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  testWidgets('representative signs in with a 2FA code, accepts location, sees his leads by stage', (tester) async {
    final seen = <http.Request>[];
    await tester.pumpWidget(StaffApp(api: fakeServer(seen, need2fa: true)));
    await settle(tester);

    await tester.enterText(find.byType(TextField).at(0), 'rep1');
    await tester.enterText(find.byType(TextField).at(1), 'secret');
    await tester.tap(find.text('دخول'));
    await settle(tester);
    expect(find.text('الكود'), findsOneWidget);

    await tester.enterText(find.byType(TextField).at(2), '123456');
    await tester.tap(find.text('تأكيد الدخول'));
    await settle(tester);
    expect(find.text('الموقع مع الشغل'), findsOneWidget);

    await tester.tap(find.text('موافق'));
    await settle(tester);
    expect(find.text('أهلاً مندوب تجربة'), findsOneWidget);
    expect(find.text('العملاء المحتملون (CRM)'), findsOneWidget);
    expect(find.text('جديدة 1'), findsOneWidget);

    // Every staff request carries the staff area and the staff cookie.
    final metaReq = seen.lastWhere((r) => r.url.path.endsWith('/meta'));
    expect(metaReq.headers['X-App-Area'], 'staff');
    expect(metaReq.headers['Cookie'], 'sid=s1');

    await tester.tap(find.text('العملاء المحتملون (CRM)'));
    await settle(tester);
    expect(find.text('شركة الأمل'), findsOneWidget);
    expect(find.text('مصنع النور'), findsOneWidget);

    await tester.tap(find.widgetWithText(ChoiceChip, 'تم التواصل'));
    await settle(tester);
    expect(find.text('شركة الأمل'), findsNothing);
    expect(find.text('مصنع النور'), findsOneWidget);
  });
}
