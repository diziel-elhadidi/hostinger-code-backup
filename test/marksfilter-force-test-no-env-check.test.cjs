'use strict';
// ============================================================================
// test/marksfilter-force-test-no-env-check.test.cjs — MARKSFILTER-FORCE-TEST-NO-ENV-CHECK
//   العيب: المفتاح القسري FORCE_TEST_FILTER كان بيفعّل فلتر الصفوف التجريبية بمتغير البيئة لوحده،
//   فأي حد يحطه على برود بيصفّر الشاشات كلها. القاعدة: المفتاح مايشتغلش بره بيئة التيست.
//   الإصلاح: 5e1873c. الدليل: على 2bc49c86 بيفشل، على 5e1873c بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const install = require('../marksfilter');
const D = { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} } };
let err = null;
try { install(D); } catch (e) { err = e; }
ok(!err && D.db.__marksFilter, 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: الفلتر بيتركّب على قاعدة', err && err.message);

process.env.FORCE_TEST_FILTER = '1';
// البوابة نفسها: على بيئة ops (برود) المفتاح القسري مرفوض
let g1 = null;
try { g1 = D.db.__marksFilter.forceFilterAllowed('1', 'ops'); } catch (e) { g1 = 'ERR'; }
ok(g1 === false, 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: FORCE_TEST_FILTER على بيئة ops ⇒ مرفوض (الفلتر مقفول)', g1);

// البوابة معروضة على الكائن نفسه — عشان أي مسار تاني يستخدمها بدل ما يقرا المتغير بنفسه
ok(typeof D.db.__marksFilter.forceFilterAllowed === 'function', 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: forceFilterAllowed متاحة على الفلتر', typeof D.db.__marksFilter.forceFilterAllowed);

const SRC = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'marksfilter.js'), 'utf8');
ok(!/process\.env\.FORCE_TEST_FILTER\s*===\s*'1'/.test(SRC), 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: مفيش قراءة مباشرة للمتغير في marksfilter', (SRC.match(/process\.env\.FORCE_TEST_FILTER[^\n]{0,30}/g) || []).slice(0, 3));
ok(/forceFilterAllowed/.test(SRC), 'MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: البوابة من envguard', null);
delete process.env.FORCE_TEST_FILTER;

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
