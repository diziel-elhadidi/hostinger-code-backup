'use strict';
// RUNALL-CAPTURES-ALL-DIALECTS (2027-01-01، أمر main): ١٨٤ ملف في الرن الكامل ظهروا «✓0 ✗0»
// والملفات نفسها لما اتشغّلت لوحدها طبعت فحص عادي. يعني العدّاد كان أعمى عن لهجات حقيقية في الشجرة.
// التيست ده بيثبّت كل لهجة لقيتها بالتشغيل الفردي + الضابط السالب: صيغة جديدة = UNRECOGNIZED.
const { judge } = require('./_marks');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const cases = [
  ['N passed, M failed',      '11b-ui-130: 6 passed, 1 failed',          0, 'FAIL', 6, 1],
  ['N pass · N fail',         'uj-x: 5 pass · 2 fail',                   0, 'FAIL', 5, 2],
  ['N ok / N fail',           'TERMS-ACCEPT-RECORD-V2: 1 ok / 4 fail',   0, 'FAIL', 1, 4],
  ['N OK / N X',              'row: 3 OK / 2 X',                         0, 'FAIL', 3, 2],
  ['N OK / 0 X',              'row: 3 OK / 0 X',                         0, 'OK',   3, 0],
  ['نجح N · فشل N (رقم بعد الكلمة)', 'النتيجة: نجح 3 · فشل 2',           0, 'FAIL', 3, 2],
  ['N ناجح، N فاشل',          'UJ-AUTH-1: 4 ناجح، 1 فاشل',               0, 'FAIL', 4, 1],
  ['TAP # pass / # fail',     'ok 1 - a\nok 2 - b\n# pass 2\n# fail 1',  0, 'FAIL', 2, 1],
  ['TAP كله ناجح',            'ok 1 - a\nok 2 - b\n# pass 2\n# fail 0',  0, 'OK',   2, 0],
  ['✓N ✗M',                   'WEIGHT-UNIT-AWARE: 7 ✓ / 2 ✗',            0, 'FAIL', 7, 2],
];
for (const [label, out, rc, want, wp, wf] of cases) {
  const j = judge(out, rc);
  ok(j.status === want, 'RUNALL-DIALECT: ' + label + ' ⇒ ' + want + ' (طلع ' + j.status + ')', { out, j });
  ok(j.pass === wp && j.fail === wf, 'RUNALL-DIALECT: ' + label + ' ⇒ العدّاد ' + wp + '/' + wf + ' (طلع ' + j.pass + '/' + j.fail + ')', j);
}

// الضابط السالب: صيغة جديدة + خروج ٠ ⇒ UNRECOGNIZED. مش نجاح، ومش سكوت.
{
  const j = judge('تم كل حاجة تمام والنتيجة مبسوطة\n', 0);
  ok(j.status === 'UNRECOGNIZED', 'RUNALL-NO-SILENT-PASS: مخرج مش مفهوم + خروج ٠ = UNRECOGNIZED (مش OK)', j);
  ok(j.status !== 'OK', 'RUNALL-NO-SILENT-PASS: مفيش نجاح صامت على مخرج مش مفهوم', j);
}

// انهيار Node بيتقرا CRASH، مش «بلا حكم»
{
  const j = judge('Error: Cannot read properties of undefined (reading \'id\')\n    at Object.<anonymous> (/x/y.js:1:1)\nNode.js v22.24.0\n', 1);
  ok(j.status === 'CRASH' && j.why === 'node-exception', 'RUNALL-DIALECT: انهيار Node = CRASH node-exception', j);
}

console.log('\nالنتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
