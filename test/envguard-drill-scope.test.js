'use strict';
// فحص نطاق حارس البيئة (envguard): إيه اللي بيتقبل كمجلد تدريب وإيه اللي لازم يفضل مرفوض.
// التشغيل: node envguard-drill-scope.test.js   (من أي مكان؛ بيحمّل envguard من الشجرة المنشورة)
//
// المطلوب بعد توسيع الحارس (main 2026-12-18 05:28Z): مسار تحت os.tmpdir() باسم يبدأ بـ dz-test- بس.
// كل مسار تاني بره جذر الدريل لازم يفضل مرفوض — ده الجزء السلبي، وهو الأهم.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// 2026-12-19 (أمر main): مفيش مسار استضافة مطلق. الحارس بيتحمّل من نفس الشجرة اللي التيست شغال منها
// (نفس الملف في الريبو وعلى السيرفر)، والمسار الثابت القديم بقى افتراضي احتياطي بس — مفيش SKIP.
const TREE = process.env.DZ_TREE || path.join(__dirname, '..');
if (!require('node:fs').existsSync(path.join(TREE, 'envguard.js'))) { console.log('FAIL: envguard.js مش موجود في ' + TREE); process.exit(1); }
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
  // 2026-12-19: الفشل بيبدأ بـ✗ عشان يظهر بالاسم في annotation الـCI (اللوج مش مقروء من الـAPI).
  rows.push((okk ? 'YES ' : '✗ NO ') + label + ' -> ' + JSON.stringify(got) + (okk ? '' : ' (متوقع ' + JSON.stringify(want) + ')'));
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

  // 2026-12-19 (أمر main): مسارات الاستضافة بتتفحص كنصوص — مش محتاجة مجلد حقيقي على القرص
  // (envOfPath دالة مسار خالصة)، وكان إنشاء مجلد جوه شجرة الاستضافة هو اللي بيكسر التيست في الـCI.
  const t6 = path.join(process.env.HOME, 'domains', 'dashboard.diziel.app', 'dz-test-abc');
  chk('prod/dz-test-* (جوه مسار منشور)', E.envOfPath(t6), null);

  const t7 = path.join(DRILL_ROOT, 'dz-test-abc');
  chk('جذر الدريل + dz-test-* (اسم غلط)', E.envOfPath(t7), null);

  const t8 = mk(os.tmpdir(), 'restore-drill', true);
  chk('tmp/restore-drill-* (اسم الدريل القديم بره الجذر)', E.envOfPath(t8), null);

  // ===== انحدار: مجلد الدريل الشرعي لازم يفضل مقبول =====
  // 2026-12-19: الحالة دي بتحتاج مجلد حقيقي **جوه جذر الاستضافة** — في الـCI مفيش الجذر،
  // فبتتخطى بتعليل مكتوب. التوأم الإيجابي في الـCI هو t1 (dz-test-* جوه TMPDIR وفيه .drill).
  let t9 = null;
  if (fs.existsSync(DRILL_ROOT)) {
    t9 = mk(DRILL_ROOT, 'restore-drill', true);
    chk('جذر الدريل + restore-drill-* + .drill', E.envOfPath(t9), 'drill');
  } else {
    rows.push('--  جذر الدريل + restore-drill-* متخطى (مفيش شجرة استضافة) — t1 فوق بيغطي الحالة الإيجابية');
  }

  // ===== عبر check() نفسه، بالكود في شجرة التيست =====
  const c1 = E.check({ dataDir: t1, codeDir: TREE });
  chk('check(): tmp/dz-test-* -> ok', c1.ok, true);
  const c2 = E.check({ dataDir: t3, codeDir: TREE });
  chk('check(): tmp/dz-other-* -> مرفوض', c2.ok, false);
  const c3 = E.check({ dataDir: t7, codeDir: TREE });
  chk('check(): جذر الدريل + dz-test-* -> مرفوض', c3.ok, false);
  if (t9) {
    const c4 = E.check({ dataDir: t9, codeDir: TREE });
    chk('check(): دريل شرعي -> ok', c4.ok, true);
  } else {
    rows.push('--  check(): دريل جذر الاستضافة متخطى (مفيش شجرة استضافة هنا) — التوأم الإيجابي c1 فوق بيغطي نفس الحارس');
  }

  // ===== حارس الكتابة على برود =====
  process.env.DIZIEL_DRILL = '1';
  process.env.DATA_DIR = t1;
  let threw = false;
  // 2026-12-19: مسار برود مطلق — assertNotProdWrite منطق مسار خالص، وكان HOME-based بيفشل في الـCI.
  try { E.assertNotProdWrite('/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db'); } catch (e) { threw = !!e.envGuard; }
  chk('assertNotProdWrite: كتابة على برود من دريل -> مرفوض', threw, true);
  // 2026-12-22 (تضييق envOfPath): الحالة الحرجة اللي ممكن التضييق يفتحها.
  // عملية DATA_DIR بتاعها في /tmp، مفيش DIZIEL_DRILL، ومفيش ملف .drill.
  // envOfPath بقت ترجّع null للمسار ده (مش بيئة معروفة) — بس drillActive لازم تفضل شايفة /tmp = دريل،
  // وإلا assertNotProdWrite هيسيب العملية دي تكتب على برود.
  const bare = mk(os.tmpdir(), 'dz-other', false);
  delete process.env.DIZIEL_DRILL;
  process.env.DATA_DIR = bare;
  chk('تضييق: /tmp عريان بقى مش دريل في envOfPath', E.envOfPath(bare), null);
  let threw2 = false;
  try { E.assertNotProdWrite('/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db'); } catch (e) { threw2 = !!e.envGuard; }
  chk('تضييق: وبرضه ممنوع يكتب على برود (حارس الكتابة ما اتضعفش)', threw2, true);
  let threw3 = false;
  try { E.assertNotProdWrite('/home/u203575446/ops-data/app.db'); } catch (e) { threw3 = !!e.envGuard; }
  chk('تضييق: مسار ops-data القديم كمان ممنوع', threw3, true);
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
