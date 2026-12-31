'use strict';
// ============================================================================
// test/harness-english-ok-markers.test.js — HARNESS-ENGLISH-OK-MARKERS
//   العيب: التيستات في الشجرة بتطبع علامتين — عربي (✓/✗) وإنجليزي (ok /x في أول
//   السطر). كل عدّاد كان بيعرف العربي بس، فملفات تيست كتير كانوا بيتسجلوا صفر ناجح
//   وصفر فاشل وبيتحسبوا نجاح من كود الخروج، يعني رقم التيستات كان مضخّم.
//   الإصلاح: عدّاد واحد (test/_marks.js) + نفس المنطق في سكربتات العدّ
//   (scripts/sec-audit.sh · ops/test-gate.sh)، وأي علامة فشل = FAIL حتى لو rc=0.
//   ملاحظة: scripts/predeploy-gate.sh فيه نفس العمى — بوابة النشر مش من نطاقي.
//   node test/harness-english-ok-markers.test.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const H = require('./_evharness').boot('engmarks');
const { countMarks, summarize } = require('./_marks');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const both = '✓ واحد\nok اتنين\n✗ تلاتة\nx أربعة\n';
const m = countMarks(both);
H.ok('١) بيعد ✓ و ok كنجاح', m.pass === 2, JSON.stringify(m));
H.ok('١) بيعد ✗ و x كفشل', m.fail === 2, JSON.stringify(m));
H.ok('١) ok جوه الكلام مش علامة', countMarks('text ok here\nbook ok\n').pass === 0, JSON.stringify(countMarks('text ok here\nbook ok\n')));
// العلامة لازم تبدأ السطر (عمود صفر) — نفس قاعدة السكربتات. مسافة قبلها مش علامة،
// عشان ما نعدّش سطور مخرجات فيها x أو ok جوه سياق تاني.
H.ok('١) العلامة لازم تبدأ السطر (المسافة قبلها مش علامة)', countMarks('   ok مسافة\n').pass === 0, JSON.stringify(countMarks('   ok مسافة\n')));
H.ok('١) مفيش تيست بيطبع العلامة بمسافة قبلها (القاعدة مطابقة للواقع)', (() => {
  const d = path.join(ROOT, 'test');
  return fs.readdirSync(d).filter((f) => /\.(test|check)\.js$/.test(f)).every((f) => !/^[ \t]+console\.log\(['\`]ok /.test(fs.readFileSync(path.join(d, f), 'utf8')));
})(), 'مفيش');

H.ok('٢) rc=0 + ✗ = FAIL', summarize('✗ واحد\n', 0).status === 'FAIL', JSON.stringify(summarize('✗ واحد\n', 0)));
H.ok('٢) rc=0 + x = FAIL', summarize('x واحد\n', 0).status === 'FAIL', JSON.stringify(summarize('x واحد\n', 0)));
H.ok('٢) rc=0 + ok بس = OK', summarize('ok واحد\nok اتنين\n', 0).status === 'OK', JSON.stringify(summarize('ok واحد\nok اتنين\n', 0)));

const ra = read('test/run-all.js');
H.ok('٣) run-all بيستورد countMarks', /require\('\.\/_marks'\)/.test(ra), 'import=' + /require\('\.\/_marks'\)/.test(ra));
H.ok('٣) run-all بيحكم من _marks: علامة فشل إنجليزية = FAIL', /M\.judge\(|summarize\(/.test(ra) && summarize('ok واحد\nx اتنين\n', 0).status === 'FAIL', 'judge=' + /M\.judge\(|summarize\(/.test(ra));

const sa = read('scripts/sec-audit.sh');
H.ok('٤) sec-audit.sh بيعد ok/x الإنجليزي', /\^ok\[\[:space:\]\]/.test(sa) && /\^x\[\[:space:\]\]/.test(sa), 'regex=' + /\^ok\[\[:space:\]\]/.test(sa));
H.ok('٤) sec-audit.sh بيعامل علامة الفشل كفشل مع rc=0', /"\$F" -gt 0 \]; then ST=FAIL/.test(sa), 'guard=' + /"\$F" -gt 0 \]; then ST=FAIL/.test(sa));
const tg = read('ops/test-gate.sh');
H.ok('٤) test-gate.sh بيعد ok/x الإنجليزي', /\^ok\[\[:space:\]\]/.test(tg) && /\^x\[\[:space:\]\]/.test(tg), 'regex=' + /\^ok\[\[:space:\]\]/.test(tg));

const dir = path.join(ROOT, 'test');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.js') || f.endsWith('.check.js'));
let engFiles = 0, engChecks = 0;
for (const f of files) {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  if (/console\.log\(['`]ok /.test(s)) { engFiles++; engChecks += (s.match(/\bok\(/g) || []).length; }
}
H.ok('٥) في ملفات بتطبع الصيغة الإنجليزية', engFiles > 20, 'ملفات: ' + engFiles + ' · فحوص تقريبية: ' + engChecks);

H.done();
