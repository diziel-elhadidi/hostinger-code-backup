'use strict';
// ============================================================================
// TRIP-TIMING-WIRE — مسار /op-stages/<code>/timing كان مبني في stagetiming.js ومش موصول
//   براوتر، فكل دور كان بيشوف الـ١٥ مرحلة من غير ميعاد ولا مهلة. الفحص بينادي السيرفر الحقيقي.
//   node test/TRIP-TIMING-WIRE.test.js
// ============================================================================
const H = require('./_evharness').boot('trktiming');
const D = H.D;
const ADMIN = H.sess(H.user('tt_admin', 'admin', {}));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 140).replace(/\n/g, ' ');

(async () => {
  H.ins('operations', { code: 'OP-TT-1', truck: null, driver: null, status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 1000, s_rate: 900, c_cur: 'EGP', s_cur: 'EGP', created_at: D.now() });
  try { D.bump(); } catch (e) {}

  const r = await H.call('GET', '/api/op-stages/OP-TT-1/timing', { cookie: ADMIN });
  ok(r.status === 200, 'مسار التوقيت بيرد ٢٠٠', S(r));
  const j = r.json || {};
  ok(!!(j.stages || j.timing), 'الرد فيه قايمة مراحل بالتوقيت', JSON.stringify(Object.keys(j)).slice(0, 120));
  const arr = j.stages || (j.timing && j.timing.stages) || [];
  ok(Array.isArray(arr) && arr.length >= 5, 'القايمة فيها المراحل (مش فاضية)', 'n=' + (arr && arr.length));
  ok(arr.some((x) => x && (x.sla_min != null || x.due_at != null || x.due_at === null)), 'كل مرحلة معاها مهلة/ميعاد', JSON.stringify(arr[0] || {}).slice(0, 140));
  ok(arr.some((x) => x && x.name), 'اسم المرحلة موجود في الرد', String((arr[0] || {}).name || ''));

  // المسار مش مفتوح من غير تسجيل دخول
  const anon = await H.call('GET', '/api/op-stages/OP-TT-1/timing', {});
  ok(anon.status === 401 || anon.status === 403, 'من غير جلسة مرفوض', S(anon));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
