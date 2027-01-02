'use strict';
// ============================================================================
// UJ-OPS-02 — لوحة التشغيل اليومية
// ----------------------------------------------------------------------------
// ١) التوقيت: تاريخ اللوحة من `cairoday.todayISO` (PL-575) مش UTC — اتقاس في compute.js:15.
// ٢) العيب: «جارية» كانت بتتفلتر بـstart_date = النهاردة، فنقلة بدأت إمبارح ولسه «في الطريق»
//    كانت تختفي من اللوحة ومن الاستثناءات («جارية بدون شاحنة أو سائق» · «نواقص مستندات»).
//    الإصلاح: «جارية» = كل اللي شغال دلوقتي (أي تاريخ بداية). «شحنات اليوم» فضلت start_date=النهاردة.
//
// node test/UJ-OPS-02-DAILY-BOARD-MOVING.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const C = require('../compute');

let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

console.log('\n=== ١) تاريخ اللوحة من القاهرة مش UTC');
const csrc = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
ok(/require\('\.\/cairoday'\)\.todayISO/.test(csrc), 'compute.js بياخد التاريخ من cairoday.todayISO (PL-575)');

console.log('\n=== ٢) «جارية» = شغال دلوقتي، بأي تاريخ بداية');
const TODAY = '2027-01-02', OLD = '2026-12-28';
const fake = {
  today: TODAY,
  R: { operations: [
    { code: 'OP-TODAY-MOV', status: 'في الطريق', start_date: TODAY, truck: 'T1', driver: 'D1', is_test: 0 },
    { code: 'OP-OLD-MOV', status: 'في الطريق', start_date: OLD, truck: null, driver: null, is_test: 0 },
    { code: 'OP-TODAY-DONE', status: 'تم التسليم', start_date: TODAY, truck: 'T2', driver: 'D2', is_test: 0 },
    { code: 'OP-TEST', status: 'في الطريق', start_date: TODAY, truck: null, driver: null, is_test: 1 },
  ] },
};
const _orig = C.computeAll; C.computeAll = () => fake;
let out = null, err = null;
try { out = require('../opsdaily').build(); } catch (e) { err = e; }
C.computeAll = _orig;
ok(!err, 'اللوحة اتبنت', err && err.message);
if (out) {
  ok(out.today.total === 2, '«شحنات اليوم» = اللي بدأ النهاردة بس (٢) — التيست مش محسوب', out.today);
  ok(out.today.moving === 2, '«جارية» = ٢ (النهاردة + اللي بدأ ٢٨ ديسمبر ولسه في الطريق)', out.today);
  ok(out.today.delivered === 1, '«اتسلّمت» = ١', out.today);
  ok(out.exceptions.unassigned === 1, '«جارية بدون شاحنة أو سائق» = ١ (النقلة القديمة اللي بلا إسناد)', out.exceptions);
  ok(out.date === TODAY, 'تاريخ اللوحة = النهاردة', out.date);
}

console.log('\n=== ٣) التيست مش تشغيل');
if (out) ok(!(out.by_stage || []).some((s) => s.status === 'في الطريق' && s.n === 3), 'النقلة التيست مش محسوبة في «في الطريق»', out.by_stage);

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
