'use strict';
// فحص نطاق حارس البيئة (envguard): إيه اللي بيتقبل كمجلد تدريب وإيه اللي لازم يفضل مرفوض.
// التشغيل: node envguard-drill-scope.test.js   (من أي مكان؛ بيحمّل envguard من الشجرة المنشورة)
//
// المطلوب بعد توسيع الحارس (main 2026-12-18 05:28Z): مسار تحت os.tmpdir() باسم يبدأ بـ dz-test- بس.
// كل مسار تاني بره جذر الدريل لازم يفضل مرفوض — ده الجزء السلبي، وهو الأهم.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TREE = process.env.DZ_TREE || '/home/u203575446/domains/test.diziel.app/nodejs';
if (!require('node:fs').existsSync(TREE)) { console.log('SKIP: no host tree at ' + TREE); process.exit(0); }   // 2026-12-18 (أمر main): الـCI مالوش الشجرة دي
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
const E = require(path.join(TREE, 'envguard.js'));

const made = [];
function mk(base, name, withDrill) {
  const d = path.join(base, name + '-' + Math.random().toString(36).slice(2, 7));
  fs.mkdirSync(d, { recursive: true });
  if (withDrill) fs.writeFileSync(path.join(d, '.drill'), '');
  made.push(d);
  return d;
}

let pass = 0, fail = 0;
const rows = [];
function chk(label, got, want) {
  const okk = got === want;
  rows.push((okk ? 'YES ' : 'NO  ') + label + ' -> ' + JSON.stringify(got) + (okk ? '' : ' (متوقع ' + JSON.stringify(want) + ')'));
  okk ? pass++ : fail++;
}

try {
  // ===== إيجابي: لازم يتقبل بعد التوسيع =====
  const t1 = mk(os.tmpdir(), 'dz-test', true);
  chk('tmp/dz-test-* وفيه .drill', E.envOfPath(t1), 'drill');

  // ===== سلبي: لازم يفضل مرفوض في كل الأحوال =====
  const t2 = mk(os.tmpdir(), 'dz-test', false);
  chk('tmp/dz-test-* من غير ملف .drill', E.envOfPath(t2), null);

  const t3 = mk(os.tmpdir(), 'dz-other', true);
  chk('tmp/dz-other-* (اسم مش dz-test)', E.envOfPath(t3), null);

  const t4 = mk(os.tmpdir(), 'dztesty', true);
  chk('tmp/dztesty-* (مفيش شرطة بعد dz-test)', E.envOfPath(t4), null);

  const t5 = mk(path.join(process.env.HOME, 'work'), 'dz-test', true);
  chk('~/work/dz-test-* (بره tmp وبره الدريل)', E.envOfPath(t5), null);

  const t6 = mk(path.join(process.env.HOME, 'domains', 'dashboard.diziel.app'), 'dz-test', true);
  chk('prod/dz-test-* (جوه مسار منشور)', E.envOfPath(t6), null);

  const t7 = mk(DRILL_ROOT, 'dz-test', true);
  chk('جذر الدريل + dz-test-* (اسم غلط)', E.envOfPath(t7), null);

  const t8 = mk(os.tmpdir(), 'restore-drill', true);
  chk('tmp/restore-drill-* (اسم الدريل القديم بره الجذر)', E.envOfPath(t8), null);

  // ===== انحدار: مجلد الدريل الشرعي لازم يفضل مقبول =====
  const t9 = mk(DRILL_ROOT, 'restore-drill', true);
  chk('جذر الدريل + restore-drill-* + .drill', E.envOfPath(t9), 'drill');

  // ===== عبر check() نفسه، بالكود في شجرة التيست =====
  const c1 = E.check({ dataDir: t1, codeDir: TREE });
  chk('check(): tmp/dz-test-* -> ok', c1.ok, true);
  const c2 = E.check({ dataDir: t3, codeDir: TREE });
  chk('check(): tmp/dz-other-* -> مرفوض', c2.ok, false);
  const c3 = E.check({ dataDir: t7, codeDir: TREE });
  chk('check(): جذر الدريل + dz-test-* -> مرفوض', c3.ok, false);
  const c4 = E.check({ dataDir: t9, codeDir: TREE });
  chk('check(): دريل شرعي -> ok', c4.ok, true);

  // ===== حارس الكتابة على برود =====
  process.env.DIZIEL_DRILL = '1';
  process.env.DATA_DIR = t1;
  let threw = false;
  try { E.assertNotProdWrite(path.join(process.env.HOME, 'domains', 'dashboard.diziel.app', 'ops-data', 'app.db')); } catch (e) { threw = !!e.envGuard; }
  chk('assertNotProdWrite: كتابة على برود من دريل -> مرفوض', threw, true);
} catch (e) {
  rows.push('NO  استثناء غير متوقع -> ' + (e && e.message));
  fail++;
} finally {
  for (const d of made) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} }
  console.log(rows.join('\n'));
  console.log('');
  console.log('RESULT ' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
}
