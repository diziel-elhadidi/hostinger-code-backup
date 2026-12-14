import 'dart:convert';

import 'package:diziel_core/diziel_core.dart';
import 'package:diziel_core/src/api/api_client.dart';
import 'package:diziel_core/src/api/http_auth_repository.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// A client signing in from a new device: the server e-mails a code and the
/// app must ask for it, then send it back as `otp` with `remember`.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('e-mail code is asked for, then sent back as otp', () async {
    final bodies = <Map<String, dynamic>>[];
    final api = ApiClient(
      baseUrl: 'https://example.test',
      area: 'client',
      client: MockClient((req) async {
        if (req.url.path.endsWith('/login')) {
          final b = jsonDecode(req.body) as Map<String, dynamic>;
          bodies.add(b);
          if (b['otp'] == null) {
            return http.Response(jsonEncode({'error': 'بعتنا كود على إيميلك', 'need_email_otp': true}), 401,
                headers: {'content-type': 'application/json; charset=utf-8'});
          }
          return http.Response('{"ok":true}', 200, headers: {'set-cookie': 'csid=abc; Path=/'});
        }
        return http.Response(jsonEncode({'user': {'username': 'cd-004', 'role': 'portal', 'party': 'CD-004', 'name': 'عميل'}}), 200,
            headers: {'content-type': 'application/json; charset=utf-8'});
      }),
    );
    final repo = HttpAuthRepository(api);
    await expectLater(repo.login('cd-004', 'pw', AppSurface.client), throwsA(isA<NeedsLoginCodeException>()));
    try {
      await repo.login('cd-004', 'pw', AppSurface.client, code: '١٢٣٤٥٦');
    } on AuthException {
      // _me may reject the fake role; the request body is what this test checks.
    }
    expect(bodies.last['otp'], '123456');
    expect(bodies.last['remember'], 1);
    expect(bodies.first.containsKey('otp'), isFalse);
    expect(bodies.first['remember'], 1);
  });
}
