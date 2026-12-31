'use strict';
// ============================================================================
// DRIVER-ACTIVE-WITHOUT-IDENTITY — سواق «نشط» من غير موبايل/رقم قومي كان بيعدّي،
//   والسواق النشط بيدخل التطبيق ويستلم نقلات. الحارس: التفعيل محتاج هوية.
//   node test/DRIVER-ACTIVE-WITHOUT-IDENTITY.test.js
// ============================================================================
const H = require('./_evharness').boot('drvid');
const ADMIN = H.sess(H.user('drv_admin', 'admin', {}));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 140).replace(/\n/g, ' ');

(async () => {
  const bad1 = await H.call('POST', '/api/drivers', { cookie: ADMIN, body: { name: 'سواق بلا هوية', status: 'نشط' } });
  ok(bad1.status === 400, 'سواق نشط من غير هوية = ٤٠٠', S(bad1));
  ok(/موبايل|قومي/.test(String(bad1.body || '')), 'الرسالة بتقول الناقص', String(bad1.body || '').slice(0, 120));

  const bad2 = await H.call('POST', '/api/drivers', { cookie: ADMIN, body: { name: 'سواق بموبايل بس', status: 'نشط', phone: '01000000555' } });
  ok(bad2.status === 400 && /قومي/.test(String(bad2.body || '')), 'موبايل من غير رقم قومي = ٤٠٠', S(bad2));

  const good = await H.call('POST', '/api/drivers', { cookie: ADMIN, body: { name: 'سواق بهوية', status: 'نشط', phone: '01000000556', national_id: '29001011200055' } });
  ok(good.status === 200, 'سواق نشط بهوية كاملة = ٢٠٠', S(good));

  const pending = await H.call('POST', '/api/drivers', { cookie: ADMIN, body: { name: 'سواق في إجازة', status: 'إجازة', national_id: '29001011200066' } });
  ok(pending.status === 200, 'سواق مش نشط (إجازة) من غير موبايل لسه مسموح — الحارس على التفعيل بس', S(pending));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
