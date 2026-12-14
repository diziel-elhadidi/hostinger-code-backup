import 'package:diziel_core/src/api/api_client.dart';
import 'package:diziel_core/src/api/device_id.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// The server keeps a party session (`csid`) apart from a staff session (`sid`)
/// and picks one by `X-App-Area`. The client must store whichever cookie the
/// server set and send it back under the same name.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  // معرّف الجهاز بيتبعت مع كل طلب، فالكوكي بقت `sid=…; did=…`. بنحقن تخزين
  // في الذاكرة بدل التخزين المشفّر (اللي مش متاح في بيئة التيست).
  DeviceIdStore memDevice() {
    final store = <String, String>{};
    return DeviceIdStore(read: (k) async => store[k], write: (k, v) async => store[k] = v);
  }

  ApiClient client(String area, List<http.Request> seen, String setCookie) => ApiClient(
        baseUrl: 'https://example.test',
        area: area,
        deviceIds: memDevice(),
        client: MockClient((req) async {
          seen.add(req);
          return req.url.path.endsWith('/login')
              ? http.Response('{"ok":true}', 200, headers: {'set-cookie': setCookie})
              : http.Response('{"ok":true}', 200);
        }),
      );

  test('party app keeps csid and sends it back with its area', () async {
    final seen = <http.Request>[];
    final api = client('client', seen, 'sid=; Path=/; Max-Age=0, csid=abc123; Path=/; HttpOnly');
    await api.post('login', {'username': 'x'});
    await api.get('portal/home');
    expect(seen.last.headers['Cookie']!.split('; ').first, 'csid=abc123');
    expect(seen.last.headers['Cookie'], contains('did='));
    expect(seen.last.headers['X-App-Area'], 'client');
    expect(seen.last.headers['X-Requested-With'], 'app');
  });

  test('sid inside csid is not mistaken for the staff cookie', () async {
    final seen = <http.Request>[];
    final api = client('supplier', seen, 'csid=zz9; Path=/; HttpOnly');
    await api.post('login', {'username': 'x'});
    await api.get('driver/home');
    expect(seen.last.headers['Cookie']!.split('; ').first, 'csid=zz9');
  });

  test('staff app keeps sid', () async {
    final seen = <http.Request>[];
    final api = client('staff', seen, 'sid=s777; Path=/; HttpOnly');
    await api.post('login', {'username': 'x'});
    await api.get('meta');
    expect(seen.last.headers['Cookie']!.split('; ').first, 'sid=s777');
    expect(seen.last.headers['X-App-Area'], 'staff');
  });
}
