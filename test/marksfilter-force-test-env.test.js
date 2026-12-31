'use strict';
// MARKSFILTER-FORCE-TEST-NO-ENV-CHECK — فلتر صفوف التيست مايتفعّلش بمتغير البيئة لوحده بره بيئة التيست.
// db.js اتصلح 22 ديسمبر (_forceFilterAllowed)، لكن marksfilter.js:61 فضل على النمط القديم:
// `if (process.env.FORCE_TEST_FILTER === '1') return true;` من غير أي شرط بيئة ⇒ أي حد يحط المتغير على برود يصفّر الشاشات.
const fs = require('node:fs'), path = require('node:path');
const G = require('../envguard');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

// ١) برود/داشبورد: المتغير مش كفاية
ok(G.forceFilterAllowed('1', 'prod') === false, 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: FORCE_TEST_FILTER=1 على برود مش بيفعّل الفلتر');
ok(G.forceFilterAllowed('1', 'dashboard') === false, 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: نفس الحاجة على الداشبورد');

// ٢) التيست: المفتاح بيفعّل زي الأول (الغرض الأصلي)
ok(G.forceFilterAllowed('1', 'test') === true, 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: على تيست المفتاح بيفعّل');

// ٣) من غير المتغير أو بقيمة تانية: مقفول في كل بيئة
ok(G.forceFilterAllowed('', 'test') === false, 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: من غير المتغير الفلتر مقفول');
ok(G.forceFilterAllowed('0', 'test') === false, 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: المتغير = 0 مش بيفعّل');

// ٤) نفس القاعدة في db.js وmarksfilter.js — ملف واحد للحقيقة
{
  const dbSrc = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
  const mfSrc = fs.readFileSync(path.join(__dirname, '..', 'marksfilter.js'), 'utf8');
  ok(/envOfCode\(__dirname\) === 'test'/.test(dbSrc), 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: db.js بيشترط بيئة التيست');
  ok(!/if \(process\.env\.FORCE_TEST_FILTER === '1'\) return true;/.test(mfSrc), 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: marksfilter.js مبقى فيه تفعيل بالمتغير لوحده');
  ok(/forceFilterAllowed\(process\.env\.FORCE_TEST_FILTER/.test(mfSrc), 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: marksfilter.js بينادي الحارس المشترك');
}

// ٥) الموديول بيتركّب فعلًا وبياخد القاعدة (من غير قاعدة بيانات حقيقية)
{
  const MF = require('../marksfilter');
  const fake = { db: { exec() {}, prepare() { return { all: () => [], get: () => null, run: () => ({}) }; } } };
  const api = MF(fake);
  ok(api && typeof api.forceFilterAllowed === 'function', 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: المفتاح مكشوف على __marksFilter للفحص');
  ok(api.forceFilterAllowed('1', 'prod') === false && api.forceFilterAllowed('1', 'test') === true, 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: المكشوف بيرجع نفس القاعدة');
}

console.log('\nmarksfilter-force-test-env: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
