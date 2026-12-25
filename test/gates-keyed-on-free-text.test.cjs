'use strict';
// ============================================================================
// test/gates-keyed-on-free-text.test.cjs — GATES-KEYED-ON-FREE-TEXT (مسار الفلوس)
//   العيب: بوابات أمنية وفلوس كانت بتقارن نص عربي حر مكتوب بالإيد في كل ملف
//   (`=== 'ملغاة'` · `= 'معتمد'` · `<> 'نعم'`)، فأي تعديل في نص واحد بيفتح بوابة في مكان تاني.
//   الإصلاح: 633835c9 — statuses.js مصدر واحد + تحويل custodyack وpaygate على الثوابت.
//   الدليل: على 633835c9^ بيفشل، على 633835c9 بيعدي.
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

let S = null, err = null;
try { S = require('../statuses'); } catch (e) { err = e; }
ok(!!S, 'GATES-KEYED-ON-FREE-TEXT: موديول statuses موجود (مصدر واحد للحالات)', err && err.message);
ok(S && S.ST && typeof S.ST === 'object', 'GATES-KEYED-ON-FREE-TEXT: ST فيه الثوابت', S && Object.keys(S || {}));

ok(S && S.ST.OP_CANCELED === 'ملغاة', 'GATES-KEYED-ON-FREE-TEXT: ST.OP_CANCELED = «ملغاة» (نفس القيمة المخزنة)', S && S.ST && S.ST.OP_CANCELED);
ok(S && S.ST.YES === 'نعم', 'GATES-KEYED-ON-FREE-TEXT: ST.YES = «نعم» (عمود العهدة)', S && S.ST && S.ST.YES);
ok(S && S.ST.APPROVED === 'معتمد', 'GATES-KEYED-ON-FREE-TEXT: ST.APPROVED = «معتمد» (اعتماد السجل)', S && S.ST && S.ST.APPROVED);

// مفيش فرق بين الثوابت والقوايم المعتمدة في meta.js — أي فرق بيتمسك مش بيتعدّي
const mm = (S && (S.MISMATCH || (S.mismatch))) || [];
ok(Array.isArray(mm) && mm.length === 0, 'GATES-KEYED-ON-FREE-TEXT: مفيش MISMATCH بين الثوابت وقوايم meta.js', mm);

// البوابات بقت بتقرا الثوابت مش النص الحر
const PG = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok(/require\('\.\/statuses'\)/.test(PG), 'GATES-KEYED-ON-FREE-TEXT: paygate.js بيستورد statuses', false);
ok(/ST\.OP_CANCELED/.test(PG), 'GATES-KEYED-ON-FREE-TEXT: paygate بيقارن ST.OP_CANCELED مش «ملغاة» حرفيًا', false);
ok(!/===\s*'ملغاة'/.test(PG), 'GATES-KEYED-ON-FREE-TEXT: مفيش مقارنة نص حر «ملغاة» في paygate', false);
const CA = fs.readFileSync(path.join(__dirname, '..', 'custodyack.js'), 'utf8');
ok(/ST\.YES/.test(CA) && !/===\s*'نعم'/.test(CA), 'GATES-KEYED-ON-FREE-TEXT: custodyack بيقارن ST.YES مش «نعم» حرفيًا', false);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
