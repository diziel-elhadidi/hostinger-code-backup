// Runs only against a LOCAL copy of diziel.app (never the live system):
//   flutter test test/live_local_test.dart --dart-define=LOCAL_DIZIEL=http://localhost:3000
@TestOn('vm')
library;

import 'dart:math';

import 'package:diziel_core/diziel_core.dart';
import 'package:flutter_test/flutter_test.dart';

const local = String.fromEnvironment('LOCAL_DIZIEL');

void main() {
  final skip = local.isEmpty || !(local.contains('localhost') || local.contains('127.0.0.1')) ? 'local server only' : null;

  test('truck types come from the admin settings', () async {
    final types = await HttpCatalogService(ApiClient(baseUrl: local)).truckTypes();
    expect(types, isNotEmpty);
  }, skip: skip);

  test('client signs up, lands under review, signs in again', () async {
    final phone = '010${(10000000 + Random().nextInt(89999999))}';
    final auth = HttpAuthRepository(ApiClient(baseUrl: local));
    final acc = await auth.register(ticket: phone, name: 'عميل تجربة محلية', password: 'local-test-1234', initialRole: AppRole.client);
    expect(acc.roles[AppRole.client], RoleStatus.pendingReview);
    await auth.logout();
    final again = await auth.login(phone, 'local-test-1234', AppSurface.client);
    expect(again.roles[AppRole.client], RoleStatus.pendingReview);
    await expectLater(auth.login(phone, 'local-test-1234', AppSurface.provider), throwsA(isA<AuthException>()));
  }, skip: skip);

  test('driver signs up and is routed to the provider app only', () async {
    final phone = '011${(10000000 + Random().nextInt(89999999))}';
    final auth = HttpAuthRepository(ApiClient(baseUrl: local));
    final acc = await auth.register(ticket: phone, name: 'سائق تجربة محلية', password: 'local-test-1234', initialRole: AppRole.driver);
    expect(acc.roles.keys, contains(AppRole.driver));
    await expectLater(auth.login(phone, 'local-test-1234', AppSurface.client), throwsA(isA<AuthException>()));
  }, skip: skip);
  // Accounts made on the temp local DB only (demo.js data + local-only password via --dart-define=LOCAL_PW).
  const pw = String.fromEnvironment('LOCAL_PW');
  final skipRoles = skip ?? (pw.isEmpty ? 'needs LOCAL_PW' : null);

  test('client signs in and loads home, team, docs and a shipment', () async {
    final api = ApiClient(baseUrl: local);
    final acc = await HttpAuthRepository(api).login('01000000101', pw, AppSurface.client);
    expect(acc.roles.keys, contains(AppRole.client));
    final portal = HttpPortalService(api);
    final home = await portal.home();
    expect(home.kind, 'client');
    expect(home.shipments, isNotEmpty);
    expect(home.requests, isNotEmpty);
    final detail = await portal.shipment(home.shipments.first.code);
    expect(detail.code, home.shipments.first.code);
    await portal.team();
    await portal.docs();
    final orders = await HttpOrderRepository(api).myOrders(acc.id);
    expect(orders, isNotEmpty);
    expect(await HttpCatalogService(api).truckTypes(), isNotEmpty);
  }, skip: skipRoles);

  test('owner signs in on the partner app and loads fleet and trips', () async {
    final api = ApiClient(baseUrl: local, area: 'supplier');
    final acc = await HttpAuthRepository(api).login('01000000111', pw, AppSurface.provider);
    expect(acc.roles.keys, contains(AppRole.owner));
    final home = await HttpPortalService(api).home();
    expect(home.kind, isNot('client'));
    expect(home.trucks, isNotEmpty);
    expect(home.shipments, isNotEmpty);
  }, skip: skipRoles);

  test('driver signs in on the partner app (area switches to driver) and loads the trip', () async {
    final api = ApiClient(baseUrl: local, area: 'supplier');
    final acc = await HttpAuthRepository(api).login('01000000121', pw, AppSurface.provider);
    expect(acc.roles.keys, contains(AppRole.driver));
    expect(api.area, 'driver');
    final home = await HttpDriverService(api).home();
    expect(home.current ?? (home.history.isEmpty ? null : home.history.first), isNotNull);
    await HttpPortalService(api).docs(driver: true);
  }, skip: skipRoles);

  test('agent signs in on the partner app (area switches to agent) and loads home', () async {
    final api = ApiClient(baseUrl: local, area: 'supplier');
    final acc = await HttpAuthRepository(api).login('01000000199', pw, AppSurface.provider);
    expect(acc.roles.keys, contains(AppRole.agent));
    expect(api.area, 'agent');
    final home = await HttpAgentService(api).home();
    expect(home, isNotNull);
  }, skip: skipRoles);

  test('an owner cannot use the client app', () async {
    final api = ApiClient(baseUrl: local);
    await expectLater(HttpAuthRepository(api).login('01000000111', pw, AppSurface.client), throwsA(isA<AuthException>()));
  }, skip: skipRoles);

  test('agent signs up with a working area; agent fleet goes to the server', () async {
    final phone = '012${(10000000 + Random().nextInt(89999999))}';
    final auth = HttpAuthRepository(ApiClient(baseUrl: local, area: 'supplier'));
    final acc = await auth.register(ticket: phone, name: 'وكيل تجربة محلية', password: 'local-test-1234', initialRole: AppRole.agent, address: 'القاهرة، مدينة نصر');
    expect(acc.roles[AppRole.agent], RoleStatus.pendingReview);
    final api = ApiClient(baseUrl: local, area: 'supplier');
    await HttpAuthRepository(api).login('01000000199', pw, AppSurface.provider);
    // الأسطول بقى مخدوم على السيرفر (`appapi.js:87`)، فمفيش رسالة «مش متاحة»
    // بتخفي الرد. أي فشل هنا لازم يكون رد حقيقي من السيرفر.
    try {
      await HttpAgentService(api).fleet();
    } on ApiException catch (e) {
      expect(e.messageAr, isNot(contains('مش متاحة')));
    }
  }, skip: skipRoles);
}
