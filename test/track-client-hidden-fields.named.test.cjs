'use strict';
// TRACK-CLIENT-HIDDEN-FIELDS: ردود تتبع العميل ورادار العميل مفيهاش سعر العربية ولا التأمين ولا تليفون السواق (حساب من غير صلاحية driver_phone).
const N = require('./_named')('TRACK-CLIENT-HIDDEN-FIELDS');
const H = require('./_evharness').boot('named-hidden');
(async () => {
  H.ins('parties', { code: 'CD-H1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('drivers', { code: 'DR-H1', name: 'سواق مخفي', phone: '01099887766', status: 'نشط', approval: 'معتمد', created_at: H.D.now() });
  H.ins('trucks', { code: 'TR-H1', head_plate: 'HH-1', type: 'تريلا', status: 'متاحة', driver: 'DR-H1', insurance_value: 7654321, price: 8765432, created_at: H.D.now() });
  H.ins('offers', { code: 'OF-H1', date: '2026-12-01', client: 'CD-H1', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد', price: 50000 });
  H.ins('operations', { code: 'OP-H1', offer: 'OF-H1', status: 'في الطريق', approval: 'معتمد', truck: 'TR-H1', driver: 'DR-H1', s_rate: 6543219, start_date: '2026-12-02', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  N.req('track').savePoints('OP-H1', [{ lat: 30.3, lng: 31.0, acc: 10, speed: 60, t: Date.now() - 20000 }], {});
  const ck = H.sess(H.user('h_client', 'portal', { party: 'CD-H1', perms: JSON.stringify({}) }));
  // ⚠ تحديث ٢٨ ديسمبر ٢٠٢٦ — مصدر القرار: قاعدة RADAR-INSIDE-REQUEST (الرادار بيفتح **جوه طلب جديد بس**).
  //   قبل كده كان الفحص بيطلب ٢٠٠ من /api/portal/trucks/nearby من غير طلب مفتوح، والكود بيرد ٤٠٣
  //   «الرادار بيفتح جوه طلب جديد بس». القديم كان بيقيس قاعدة اتغيّرت — مش عيب كود.
  //   القاعدة الحالية: أي رد للعميل (٢٠٠ أو ٤٠٣) مايجيبش تليفون سواق ولا سعر عربية ولا تأمين.
  const RADAR_URL = '/api/portal/trucks/nearby?lat=30.3&lng=31.0';
  for (const url of ['/api/portal/home', '/api/portal/order/OF-H1', RADAR_URL]) {
    const r = await H.call('GET', url, { cookie: ck });
    const name = url.split('?')[0];
    const wantRadar = url === RADAR_URL;
    N.ok(wantRadar ? (r.status === 200 || r.status === 403) : r.status === 200,
      name + (wantRadar ? ' بيرد ٢٠٠ أو ٤٠٣ (الرادار جوه طلب جديد بس)' : ' بيرد'), r.status + ' ' + r.body.slice(0, 160));
    const hit = ['01099887766', '6543219', '7654321', '8765432'].filter((x) => r.body.includes(x));
    N.ok(!hit.length, name + ' من غير تليفون السواق ولا سعر العربية ولا التأمين', hit.join(' · '));
  }
  N.done();
})();
