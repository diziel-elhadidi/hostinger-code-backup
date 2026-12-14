import 'dart:convert';
import 'package:diziel_core/src/api/api_client.dart';
import 'package:diziel_core/src/api/device_id.dart';
import 'package:diziel_core/src/api/portal_service.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test('transferInfo عبر HttpPortalService', () async {
    const raw = '{"enabled":true,"operation":"OP-2026-903","due":4250,"cur":"EGP","ref":"BL","channel":"bank","pay_number":"01000192313","no_number":false,"cst":"","state":{"status":"pending_review"},"accounts":[{"channel":"bank","holder":"ديزل","bank":"بنك مصر","account_no":"07900001000005137","iban":"EG910002079007900001000005137"}]}';
    final seen = <String>[];
    final api = ApiClient(
      baseUrl: 'https://example.test',
      client: MockClient((req) async {
        seen.add(req.url.toString());
        return http.Response(raw, 200, headers: {'content-type': 'application/json'});
      }),
      deviceIds: DeviceIdStore(read: (k) async => null, write: (k, v) async {}),
    );
    final svc = HttpPortalService(api);
    final info = await svc.transferInfo('OP-2026-903');
    // ignore: avoid_print
    print('url=${seen.single} due=${info.due} hasDue=${info.hasDue}');
    expect(info.hasDue, isTrue);
  });

  test('sendTransfer بيبعت الصورة base64 والرقم، والرد «بانتظار» مش مدفوع', () async {
    const raw = '{"id":41,"status":"pending_review","transfer_ref":"TR-2026-1174","match":false,"due":0,"pay_number":"01000192313"}';
    late Map<String, dynamic> sent;
    final api = ApiClient(
      baseUrl: 'https://example.test',
      client: MockClient((req) async {
        sent = jsonDecode(req.body) as Map<String, dynamic>;
        return http.Response(raw, 200, headers: {'content-type': 'application/json'});
      }),
      deviceIds: DeviceIdStore(read: (k) async => null, write: (k, v) async {}),
    );
    final r = await HttpPortalService(api).sendTransfer(
      operation: 'OP-2026-903',
      channel: 'instapay',
      amount: 4250,
      refNo: '884211',
      fileName: 'receipt.jpg',
      bytes: const [1, 2, 3],
    );
    expect(sent['operation'], 'OP-2026-903');
    expect(sent['channel'], 'instapay');
    expect(sent['amount'], 4250);
    expect(sent['ref_no'], '884211');
    expect(sent['file_name'], 'receipt.jpg');
    expect(sent['data'], base64Encode(const [1, 2, 3]));
    // الحالة من السيرفر: مش مدفوعة.
    expect(r.match, isFalse);
    expect(r.labelAr, 'بانتظار تأكيد الحسابات');
  });
}
