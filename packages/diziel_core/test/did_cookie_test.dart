import 'dart:convert';

import 'package:diziel_core/src/api/api_client.dart';
import 'package:diziel_core/src/api/device_id.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  const id = '0123456789abcdef0123456789abcdef';

  test('الكوكي بتتبعت في كل طلب وفيها did', () async {
    final seen = <http.BaseRequest>[];
    final client = MockClient((req) async {
      seen.add(req);
      return http.Response(jsonEncode({'ok': true}), 200, headers: {'content-type': 'application/json'});
    });
    final store = <String, String>{DeviceIdStore.key: id};
    final api = ApiClient(
      baseUrl: 'https://test.diziel.app',
      client: client,
      deviceIds: DeviceIdStore(read: (k) async => store[k], write: (k, v) async => store[k] = v),
    );

    await api.get('portal/home');
    await api.post('portal/requests', {'x': 1});

    expect(seen.length, 2);
    for (final r in seen) {
      final cookie = r.headers['Cookie'] ?? r.headers['cookie'] ?? '';
      expect(cookie.contains('did=$id'), isTrue, reason: '${r.method} ${r.url} cookie=$cookie');
      expect(r.headers['X-Requested-With'] ?? r.headers['x-requested-with'], 'app');
    }
  });

  test('قيمة السيرفر في Set-Cookie بتتحفظ وبتتبعت بعدها', () async {
    const fromServer = 'fedcba9876543210fedcba9876543210';
    final seen = <String>[];
    final client = MockClient((req) async {
      seen.add(req.headers['Cookie'] ?? req.headers['cookie'] ?? '');
      if (seen.length == 1) {
        return http.Response('{}', 200, headers: {'content-type': 'application/json', 'set-cookie': 'did=$fromServer; Path=/; HttpOnly'});
      }
      return http.Response('{}', 200, headers: {'content-type': 'application/json'});
    });
    final store = <String, String>{};
    final api = ApiClient(
      baseUrl: 'https://test.diziel.app',
      client: client,
      deviceIds: DeviceIdStore(read: (k) async => store[k], write: (k, v) async => store[k] = v),
    );

    await api.get('me');
    await Future<void>.delayed(Duration.zero);
    await api.get('me');

    expect(store[DeviceIdStore.key], fromServer, reason: 'قيمة السيرفر لازم تتحفظ');
    expect(seen.last.contains('did=$fromServer'), isTrue, reason: seen.last);
  });

  test('تخزين الجهاز لو فشل: الطلب بيخرج بـdid من الذاكرة، والفشل بيتسجل', () async {
    final seen = <String>[];
    final client = MockClient((req) async {
      seen.add(req.headers['Cookie'] ?? req.headers['cookie'] ?? '');
      return http.Response('{}', 200, headers: {'content-type': 'application/json'});
    });
    final api = ApiClient(
      baseUrl: 'https://test.diziel.app',
      client: client,
      deviceIds: DeviceIdStore(
        read: (k) async => throw StateError('storage locked'),
        write: (k, v) async => throw StateError('storage locked'),
      ),
    );

    await api.get('me');

    final did = RegExp(r'did=([a-f0-9]{32})').firstMatch(seen.single)?.group(1);
    expect(did, isNotNull, reason: 'ممنوع طلب من غير did: ${seen.single}');
    expect(api.deviceIdPersisted, isFalse, reason: 'الفشل مايعديش بصمت');
  });

  test('نفس الـdid في كل الطلبات حتى لو التخزين مقفول', () async {
    final seen = <String>[];
    final client = MockClient((req) async {
      seen.add(req.headers['Cookie'] ?? req.headers['cookie'] ?? '');
      return http.Response('{}', 200, headers: {'content-type': 'application/json'});
    });
    final api = ApiClient(
      baseUrl: 'https://test.diziel.app',
      client: client,
      deviceIds: DeviceIdStore(
        read: (k) async => throw StateError('storage locked'),
        write: (k, v) async => throw StateError('storage locked'),
      ),
    );

    await api.get('me');
    await api.get('me');
    await api.get('me');

    final dids = seen.map((c) => RegExp(r'did=([a-f0-9]{32})').firstMatch(c)?.group(1)).toSet();
    expect(dids.length, 1, reason: 'كل الطلبات لازم تحمل نفس الجهاز: $seen');
    expect(dids.single, isNotNull);
  });
}
