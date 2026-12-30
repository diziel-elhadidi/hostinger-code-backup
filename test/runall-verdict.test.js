'use strict';
// test/runall-verdict.test.js — حكم الـrunner على الطباعة (TEST-HARNESS-TRUTH)
// 2026-12-25 6:17 م قرار محمد + مراجعة كلود 6:33 م:
//   «0 ✗ — ALL OK» و«PASSED —» = نجاح · سطر بيبدأ بـ✗ أو x = فشل · خروج ١ = فشل · خروج ٠ وطباعة فشل = فشل.
// وrun-all.js وبوابة النشر بياخدوا نفس الحكم من test/_marks.js:judge — مصدر واحد.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const M = require('./_marks');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const cases = [
  ['0 ✗ — ALL OK', 0, 'OK', 'صفر فشل = نجاح'],
  ['PASSED —', 0, 'OK', 'PASSED = نجاح'],
  ['✗ الفحص ده فشل', 0, 'FAIL', 'سطر بيبدأ بـ✗ = فشل'],
  ['x something broke', 0, 'FAIL', 'سطر بيبدأ بـx = فشل'],
  ['ok done', 1, 'FAIL', 'خروج ١ = فشل'],
  ['✓ فحص ناجح\n✗ فحص فاشل', 0, 'FAIL', 'خروج ٠ وطباعة ✗ = فشل'],
  ['9 ✓ / 0 ✗', 0, 'OK', 'ملخص «9 ✓ / 0 ✗» = نجاح'],
  ['3 ناجح، 2 فاشل', 0, 'FAIL', 'ملخص فيه فشل = فشل'],
  ['', 0, 'FAIL', 'مفيش أي دليل = no-verdict'],
  ['SKIP مش شرط متحقق', 2, 'SKIP', 'كود ٢ + SKIP = تخطّي'],
  // لهجات الشجرة الحقيقية (MARK-DIALECTS)
  ['OK 103 — 30/30 فحص: صفحة كيف نعمل معك', 0, 'OK', 'لهجة «OK — N/N فحص» = نجاح'],
  ['PASS key has an expiry\nPASS key auto-deactivates\n433: 13 passed, 0 failed', 0, 'OK', 'لهجة «PASS + N passed, M failed» = نجاح'],
  ['PASS a\nFAIL b — reason\n433: 12 passed, 1 failed', 0, 'FAIL', 'لهجة «FAIL + passed/failed» مع خروج ٠ = فشل'],
  ['RESULT PASS 7/7', 0, 'OK', '«RESULT PASS 7/7» = نجاح'],
  ['RESULT FAIL 0/1', 1, 'FAIL', '«RESULT FAIL» = فشل'],
  ['YES no user -> null\nRESULT YES pass=10 fail=0', 0, 'OK', 'لهجة «YES + pass=10 fail=0» = نجاح'],
  ['NO — الشرط مافيش\nRESULT YES pass=9 fail=1', 0, 'FAIL', 'لهجة «NO + pass=9 fail=1» = فشل'],
  ['كله نجح (247 سطر فيه noTest · 851 ملف)', 0, 'OK', '«كله نجح» = نجاح'],
  ['OK — مفيش أي دالة متعرّفة مرتين', 0, 'OK', '«OK —» في أول السطر = نجاح'],
  // MARKS-START-OF-LINE-ONLY: العلامة جوه بيانات مش فشل (agent-roster طبع «5/50» وبعده سطر ok)
  ['5/50\nok   - الفحص ده ناجح', 0, 'OK', 'الملخص الرقمي مابيعدّيش على سطر جديد'],
  ['ok a\nx = 5', 0, 'OK', 'x متبوعة بـ= بيانات، مش علامة فشل'],
  ['ok a\nx بند في مصفوفة', 0, 'FAIL', 'x في أول السطر ووراها كلام = علامة فشل'],
  ['✓ فحص ناجح', 0, 'OK', 'سطر ✓ واحد بلا عدّاد = نجاح (وجود ✓ دليل)'],
  ['✓ فحص ناجح', 1, 'FAIL', '✓ مع خروج ١ = فشل (كود الخروج بيغلب)'],
  ['54 ok, 0 failed', 0, 'OK', '«54 ok, 0 failed» = نجاح'],
  ['54 ok, 3 failed', 0, 'FAIL', 'عدّاد فشل حقيقي = فشل'],
];
for (const [out, rc, want, label] of cases) {
  const j = M.judge(out, rc);
  ok(j.status === want, label + ' → ' + want, { got: j.status, why: j.why });
}

// البوابة بتاخد نفس الحكم من نفس المصدر
const tmp = path.join(require('node:os').tmpdir(), 'dz-test-gatemarks-' + Math.random().toString(36).slice(2) + '.log');
const gate = path.join(__dirname, '..', 'scripts', 'gate-marks.sh');
const runGate = (text, rc) => {
  fs.writeFileSync(tmp, text);
  try { return { rc: 0, out: execFileSync('bash', [gate, tmp, String(rc)], { encoding: 'utf8' }) }; }
  catch (e) { return { rc: e.status, out: String(e.stdout || '') }; }
};
let g = runGate('0 ✗ — ALL OK\n', 0);
ok(g.rc === 0 && /PASS/.test(g.out), 'البوابة: «0 ✗ — ALL OK» بتعدّي', g);
g = runGate('✗ فحص فاشل\n', 0);
ok(g.rc !== 0 && /FAIL_MARKS/.test(g.out), 'البوابة: سطر ✗ مع خروج ٠ = FAIL_MARKS', g);
g = runGate('PASSED —\n', 0);
ok(g.rc === 0, 'البوابة: PASSED بتعدّي', g);
try { fs.rmSync(tmp, { force: true }); } catch (e) {}

// run-all.js بياخد الحكم من _marks مش من نسخة مكررة
const src = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
ok(/M\.judge\(out, r\.status\)/.test(src), 'run-all.js بيستخدم _marks.judge');
ok(!/warnMark/.test(src), 'مفيش warnMark بيرجّع الفشل لتحذير');

console.log('\nRUNALL-VERDICT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
