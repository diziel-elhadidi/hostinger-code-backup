'use strict';
// RUNALL-COUNTS-X-MARK-AS-OK — تيست بيطبع ✗ ويخرج 0 لازم يتسجل FAIL مش OK.
// قبل الإصلاح: `const status = r.status === 0 ? 'OK' : …` ⇒ الـ✗ كان للعرض بس، وscripts/predeploy-gate.sh
// بياخد rc فيورّث العمى (تيست بيفشل وبيعدّي البوابة).
const fs = require('node:fs'), path = require('node:path');
const { summarize } = require('./_marks');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

// ١) العيب الأصلي: مخرَج فيه ✗ والكود خرج 0
{
  const s = summarize('✓ واحد\n✗ اتنين\n', 0);
  ok(s.status === 'FAIL', 'RUNALL-COUNTS-X-MARK-AS-OK: ✗ مع خروج 0 = FAIL (قرار محمد ٢٥/١٢ — «✗ = FAIL»)', s);
  ok(s.pass === 1 && s.fail === 1, 'RUNALL-COUNTS-X-MARK-AS-OK: الأعداد بتتطبع زي ما هي', s);
}

// ٢) نفس العيب بالعلامة الإنجليزي
ok(summarize('ok واحد\nx اتنين\n', 0).status === 'FAIL', 'RUNALL-COUNTS-X-MARK-AS-OK: `x ` إنجليزي مع خروج 0 = FAIL (نفس القاعدة)');

// ٣) مفيش فشل + خروج 0 = OK
ok(summarize('✓ واحد\n✓ اتنين\n', 0).status === 'OK', 'RUNALL-COUNTS-X-MARK-AS-OK: كل العلامات ناجحة = OK');

// ٤) خروج غير صفري = FAIL زي الأول
ok(summarize('✓ واحد\n', 1).status === 'FAIL', 'RUNALL-COUNTS-X-MARK-AS-OK: خروج 1 = FAIL');

// ٥) SKIP (كود 2) بيفضل SKIP حتى لو فيه ✗ — مش فشل ومش نجاح
ok(summarize('SKIP: مش قادر\n', 2).status === 'SKIP', 'RUNALL-COUNTS-X-MARK-AS-OK: كود 2 + كلمة SKIP = SKIP');
ok(summarize('✗ حاجة\n', 2).status === 'CRASH', 'RUNALL-COUNTS-X-MARK-AS-OK: كود 2 من غير SKIP = CRASH (انهيار مايتحسبش تخطّي)');

// ٦) run-all نفسه بيطبّق القاعدة (مش بس summarize)
{
  const ra = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
  ok(!/r\.status === 0 \? 'OK'/.test(ra), 'RUNALL-COUNTS-X-MARK-AS-OK: run-all.js مابقاش ياخد الحالة من كود الخروج لوحده');
  ok(/M\.judge\(|summarize\(/.test(ra), 'RUNALL-COUNTS-X-MARK-AS-OK: run-all بيحكم من _marks (مصدر واحد) مش من نص');
}

console.log('\nrunall-x-fails: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
