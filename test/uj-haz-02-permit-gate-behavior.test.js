'use strict';
// UJ-HAZ-02 — «الإعلان مسموح · التنفيذ مقفول»: عرض خطرة مايعدّيش من «جديد» للتسعير قبل تفويض الحمولة،
// والعميل مايقدرش يكتب التفويض بنفسه.
//   node test/uj-haz-02-permit-gate-behavior.test.js
const H = require('./_evharness').boot('haz02b');
const D = H.D;
(async () => {
  const P = 'C-HZ2';
  H.ins('parties', { client_class: 'فرد', national_id: '29001011234546', code: P, name: 'عميل خطرة ٢', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000122', email: 'hz2@x.co', is_test: 0 });
  H.ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const uid = H.user('haz2_u', 'portal', { party: P, perms: JSON.stringify({ accounts: true, request: true }) });
  const sid = H.user('haz2_s', 'admin');
  const C = H.sess(uid), S = H.sess(sid);
  const BASE = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, // ٢٨ ديسمبر ٢٠٢٦: التاريخ كان في الماضي فالسيرفر بيرفض الطلب («آخر ميعاد تسليم في الماضي») قبل ما يوصل لبوابة البضاعة الخطرة.
  // التيست بيقيس بوابة التصريح مش التقويم — التاريخ بقى في المستقبل.
  deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'insured', cargo_value: 500000 };
  const row = (code) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(code)) || {};

  // قرار محمد ٢٥ ديسمبر ٦:٥٨ م: المواد الخطرة مقفولة في الإطلاق — فمفيش عرض خطرة يتعمل أصلاً.
  const r1 = await H.call('POST', '/api/portal/requests', { cookie: C, body: Object.assign({}, BASE, { hazardous: true }) });
  H.ok('إعلان بضاعة خطرة = ٤٠٠ مرفوض', r1.status === 400 && /المواد الخطرة مش متاحة/.test(String(r1.body)), r1.status + ' · ' + String(r1.body).slice(0, 140));
  H.ok('كود الرفض HAZARDOUS_NOT_AVAILABLE', !!(r1.json && r1.json.code === 'HAZARDOUS_NOT_AVAILABLE'), r1.json && r1.json.code);

  const r2 = await H.call('POST', '/api/portal/requests', { cookie: C, body: Object.assign({}, BASE, { hazardous: true, permit_cargo_auth: 'نعم' }) });
  H.ok('تفويض الحمولة من العميل مايخلّصش الطلب', r2.status === 400, r2.status + ' · ' + String(r2.body).slice(0, 120));

  const r3 = await H.call('POST', '/api/portal/requests', { cookie: C, body: BASE });
  const A = r3.json && r3.json.code;
  H.ok('الطلب العادي مقبول', r3.status === 200 && !!A, r3.status + ' · ' + String(r3.body).slice(0, 120));
  const r4 = await H.call('PUT', '/api/offers/' + A, { cookie: S, body: { status: 'قيد التسعير' } });
  H.ok('الطلب العادي بيكمل للتسعير', r4.status === 200 && String(row(A).status) === 'قيد التسعير', { s: r4.status, st: row(A).status });

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
