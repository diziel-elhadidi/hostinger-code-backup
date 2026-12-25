'use strict';
// test/runall-counts-x-mark-as-ok.test.js — RUNALL-COUNTS-X-MARK-AS-OK
// العيب: العدّاد كان بياخد كود الخروج بس (`r.status === 0 ? 'OK'`)، فتيست بيطبع ✗ ويخرج ٠
// كان بيتسجل OK، وscripts/predeploy-gate.sh بيورّث نفس العمى.
// الإصلاح المبني في الشجرة: test/_marks.js — summarize() بيحوّل أي علامة فشل لـFAIL حتى لو rc=0.
// ملاحظة (مهمة): run-all.js لسه بيستورد countMarks للعرض بس ومش بيستخدم summarize للحكم —
// يعني القاعدة مطبّقة في العدّاد المشترك، ولسه محتاجة قرار قبل ما تتوصل بالران (بيقلب بوابة النشر).
const fs = require('node:fs'), path = require('node:path');
const M = require('./_marks');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

ok(typeof M.summarize === 'function', 'the shared judge summarize() exists in test/_marks.js');

// ١) علامة فشل عربي + خروج ٠ = FAIL (ده جوهر البند)
ok(M.summarize('✓ واحد\n✗ اتنين\n', 0).status === 'FAIL', 'Arabic ✗ with exit 0 is FAIL', M.summarize('✓ واحد\n✗ اتنين\n', 0));
// ٢) علامة فشل إنجليزي (x في أول السطر) + خروج ٠ = FAIL
ok(M.summarize('ok a\nx b\n', 0).status === 'FAIL', 'English x-prefix with exit 0 is FAIL', M.summarize('ok a\nx b\n', 0));
// ٣) مفيش علامة فشل وخروج ٠ = OK
ok(M.summarize('ok a\nok b\n', 0).status === 'OK', 'clean output with exit 0 is OK', M.summarize('ok a\nok b\n', 0));
// ٤) خروج ١ = FAIL مهما كان المخرَج
ok(M.summarize('ok a\n', 1).status === 'FAIL', 'exit 1 is FAIL', M.summarize('ok a\n', 1));
// ٥) خروج ٢ = SKIP
ok(M.summarize('SKIP\n', 2).status === 'SKIP', 'exit 2 is SKIP', M.summarize('SKIP\n', 2));
// ٦) العدّاد بيعد العلامتين (عربي/إنجليزي) — العيب القديم كان بيعد العربي بس
const c = M.countMarks('✓ a\nok b\n✗ c\nx d\n');
ok(c.pass === 2 && c.fail === 2, 'countMarks counts both marker styles', c);

// ٧) الحالة الحقيقية للتوصل: run-all.js بيستورد العدّاد، والحكم لسه بكود الخروج (قرار مفتوح عند main)
const ra = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
ok(/require\('\.\/_marks'\)/.test(ra), 'run-all.js imports the shared counter');
// ٨) مرحلة ١ (أمر main ٢٥ ديسمبر): summarize() بيتنادي ويطبع تقرير قياس منفصل — من غير تغيير كود الخروج
ok(/const \{ countMarks, summarize \} = require\('\.\/_marks'\)/.test(ra), 'run-all.js imports summarize() as well as countMarks');
ok(/SUMMARIZE-FAIL-EXIT0/.test(ra), 'run-all.js prints the SUMMARIZE-FAIL-EXIT0 measurement report');
ok(/summarize\(out, r\.status\)/.test(ra), 'run-all.js calls summarize(out, r.status) for every finished file');
ok(/r\.status === 0 \? 'OK'/.test(ra), 'exit code is still the judge — the measurement report does not change the verdict');

console.log('\nrunall-counts-x-mark-as-ok: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
