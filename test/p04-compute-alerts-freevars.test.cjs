'use strict';
// COMPUTE-ALERTS-S + COMPUTE-DEPT-VARIANCE — التنبيهات كانت بتقع بـReferenceError.
//   (١) `S.alert_days` جوه alerts و`S` معرّف في computeAll بس ⇒ أول ناقل «عام» بيوقع التنبيهات كلها.
//   (٢) `const v = DP.variance(...)` كان **جوه تعليق //** والاستخدام `${v.diff}` تحته ⇒ ReferenceError.
//   الفحص: نادي alerts الحقيقي على قاعدة فيها ناقل «عام» برخصة نقل، ونتأكد إنه مابيرميش.
const H = require('./_evharness').boot('compute-alerts');
const D = H.D;
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

(async () => {
  const C = require('../compute');
  const now = new Date().toISOString();
  const soon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  D.db.prepare("INSERT INTO parties(code,name,type,supplier_class,transport_license_exp,approval,created_at,updated_at) VALUES('PT-AL','ناقل اختبار','مورد','عام',?, 'معتمد',?,?)")
    .run(soon, now, now);

  let threw = null, out = null;
  try { out = C.alerts({ id: 1, role: 'admin', username: 'admin-t' }); } catch (e) { threw = String((e && e.message) || e); }
  ok('١) alerts مابيرميش ReferenceError', threw === null, threw ? threw.slice(0, 80) : 'نضيف');
  // alerts بترجّع كائن (فيه alerts/عدّادات) مش مصفوفة — المهم إن النداء رجع كائن مش undefined
  ok('٢) بيرجّع نتيجة مش undefined', out && typeof out === 'object', out ? Object.keys(out).slice(0, 5).join(',') : 'مفيش');

  const A = require('../astscan.js'), fs = require('node:fs'), path = require('node:path');
  const free = A.freeNames(A.parse(fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8')).ast).map((x) => x.name);
  ok('٣) صفر أسماء حرة في compute.js', free.length === 0, free.join(',') || 'نضيف');

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass: pass });
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
