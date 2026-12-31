'use strict';
// ============================================================================
// NON-GET-403-WITHOUT-XRW-HEADER — كل طلب غير GET من غير هيدر x-requested-with بيتضرب 403،
//   والـGET مابيتأثرش، والهيدر بيرجّع الطلب يعدّي. الفحص بينادي السيرفر الحقيقي.
//   node test/NON-GET-403-WITHOUT-XRW-HEADER.test.js
// ============================================================================
const H = require('./_evharness').boot('xrw');
const ADMIN = H.sess(H.user('xrw_admin', 'admin', {}));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 120).replace(/\n/g, ' ');

(async () => {
  const noHdr = { 'x-requested-with': '' };
  const withHdr = { 'x-requested-with': 'app' };

  const BODY = { from_place_id: 'PL-X', to_place_id: 'PL-Y', start_date: '2026-12-30', c_rate: 1, s_rate: 1, c_cur: 'EGP', s_cur: 'EGP' };
  const p1 = await H.call('POST', '/api/operations', { cookie: ADMIN, headers: noHdr, body: BODY });
  ok(p1.status === 403, 'POST من غير الهيدر = 403', S(p1));
  ok(/طلب غير صالح/.test(String(p1.body || '')), 'الرسالة تقول «طلب غير صالح» مش خطأ داخلي', String(p1.body || '').slice(0, 80));

  const p2 = await H.call('POST', '/api/operations', { cookie: ADMIN, headers: withHdr, body: BODY });
  ok(p2.status !== 403, 'نفس الطلب بالهيدر مابيتضربش 403', S(p2));

  const g1 = await H.call('GET', '/api/meta', { cookie: ADMIN, headers: noHdr });
  ok(g1.status === 200, 'GET من غير الهيدر شغال', S(g1));

  // الهيدر على طلب من غير جلسة مايفتحش الباب
  const p3 = await H.call('POST', '/api/operations', { headers: withHdr, body: BODY });
  ok(p3.status === 401 || p3.status === 403, 'الهيدر مش بديل عن الجلسة', S(p3));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
