'use strict';
// UJ-HAZ-01 — التصريح بالبضاعة الخطرة: البوابة بتقبله، بيتسجل على الطلب، وبيتكتب في التدقيق.
//   node test/uj-haz-01-hazardous-behavior.test.js
const H = require('./_evharness').boot('haz01b');
const D = H.D;
(async () => {
  const P = 'C-HZ1';
  H.ins('parties', { client_class: 'فرد', code: P, name: 'عميل خطرة ١', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000121', email: 'hz1@x.co', is_test: 0 });
  H.ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const uid = H.user('haz1_u', 'portal', { party: P, perms: JSON.stringify({ accounts: true, request: true }) });
  const cookie = H.sess(uid);
  const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, deliver_by: '2026-12-26', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000 };
  const post = (b) => H.call('POST', '/api/portal/requests', { cookie, body: b });
  const row = (r) => (r.json && r.json.code) ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(r.json.code) : null;

  const r1 = await post(Object.assign({}, BASE, { hazardous: true }));
  H.ok('hazardous:true = ٢٠٠ (مش «حقل غير معروف»)', r1.status === 200, r1.status + ' · ' + String(r1.body).slice(0, 160));
  const o1 = row(r1);
  H.ok('التصريح اتسجل على الطلب «نعم»', !!o1 && String(o1.hazardous) === 'نعم', o1 && o1.hazardous);
  const aud = Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='request_hazardous_declared'").get().c);
  H.ok('التصريح اتكتب في التدقيق', aud >= 1, aud);

  const r2 = await post(BASE);
  const o2 = row(r2);
  H.ok('من غير الحقل = ٢٠٠ و«لا»', r2.status === 200 && !!o2 && (!o2.hazardous || String(o2.hazardous) === 'لا'), { s: r2.status, v: o2 && o2.hazardous });
  const r3 = await post(Object.assign({}, BASE, { hazardous: false }));
  const o3 = row(r3);
  H.ok('hazardous:false = ٢٠٠ و«لا»', r3.status === 200 && !!o3 && (!o3.hazardous || String(o3.hazardous) === 'لا'), { s: r3.status, v: o3 && o3.hazardous });
  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
