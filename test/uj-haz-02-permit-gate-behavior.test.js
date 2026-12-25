'use strict';
// UJ-HAZ-02 — «الإعلان مسموح · التنفيذ مقفول»: عرض خطرة مايعدّيش من «جديد» للتسعير قبل تفويض الحمولة،
// والعميل مايقدرش يكتب التفويض بنفسه.
//   node test/uj-haz-02-permit-gate-behavior.test.js
const H = require('./_evharness').boot('haz02b');
const D = H.D;
(async () => {
  const P = 'C-HZ2';
  H.ins('parties', { client_class: 'فرد', code: P, name: 'عميل خطرة ٢', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000122', email: 'hz2@x.co', is_test: 0 });
  H.ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const uid = H.user('haz2_u', 'portal', { party: P, perms: JSON.stringify({ accounts: true, request: true }) });
  const sid = H.user('haz2_s', 'admin');
  const C = H.sess(uid), S = H.sess(sid);
  const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, deliver_by: '2026-12-26', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000 };
  const row = (code) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(code)) || {};

  const r1 = await H.call('POST', '/api/portal/requests', { cookie: C, body: Object.assign({}, BASE, { hazardous: true }) });
  const A = r1.json && r1.json.code;
  H.ok('الإعلان مقبول من البوابة', r1.status === 200 && !!A, r1.status + ' · ' + String(r1.body).slice(0, 140));
  H.ok('الإقرار متسجل على الطلب', String(row(A).hazardous || '') === 'نعم', row(A).hazardous);

  const r2 = await H.call('PUT', '/api/offers/' + A, { cookie: S, body: { status: 'قيد التسعير' } });
  H.ok('خطرة بلا تصريح → ٤٠٠ برسالة واضحة', r2.status === 400 && /التصريح الكتابي/.test(String((r2.json && r2.json.error) || r2.body)), { s: r2.status, e: r2.json && r2.json.error });
  H.ok('الطلب ماتحركش', String(row(A).status) !== 'قيد التسعير', row(A).status);
  const aud = Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='hazard_permit_block'").get().c);
  H.ok('المحاولة اتسجلت في التدقيق', aud >= 1, aud);

  const r3 = await H.call('PUT', '/api/offers/' + A, { cookie: S, body: { permit_cargo_auth: 'نعم' } });
  H.ok('الموظف سجّل تفويض الحمولة', r3.status === 200, r3.status + ' · ' + String(r3.body).slice(0, 120));
  const r4 = await H.call('PUT', '/api/offers/' + A, { cookie: S, body: { status: 'قيد التسعير' } });
  H.ok('بعد التصريح: التسعير عدى', r4.status === 200 && String(row(A).status) === 'قيد التسعير', { s: r4.status, st: row(A).status });

  const r5 = await H.call('POST', '/api/portal/requests', { cookie: C, body: Object.assign({}, BASE, { hazardous: true, permit_cargo_auth: 'نعم' }) });
  const B = r5.json && r5.json.code;
  H.ok('تفويض الحمولة من العميل اترمي', !!B && String(row(B).permit_cargo_auth || '') !== 'نعم', { s: r5.status, v: row(B).permit_cargo_auth });
  const r6 = await H.call('PUT', '/api/offers/' + B, { cookie: S, body: { status: 'قيد التسعير' } });
  H.ok('وبرضه مقفول على العميل', r6.status === 400, r6.status);
  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
