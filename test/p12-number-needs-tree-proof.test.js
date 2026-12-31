'use strict';
// p12-number-needs-tree-proof.test.js — بند الشيت AGGREGATE-TEST-NUMBER-WITHOUT-TREE-PROOF (P12)
// البند: أي رقم تيستات من غير إثبات إن الشجرة ما اتغيّرتش وقت الران = رقم مش صالح.
// التيست بيقيس run-all.js: بياخد الـsha في الأول (قفل)، لكن السطر اللي بيطلع الرقم (RUN_SUMMARY/TOTAL)
// مافيهوش sha، ومفيش أي إعادة فحص للشجرة في الآخر — يعني الرقم مش مربوط بدليل.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

ok(/git rev-parse HEAD/.test(SRC), '١) run-all بياخد sha الشجرة في أول الران');
ok(/LOCK_ACQUIRED pid=' \+ process\.pid \+ ' sha=' \+ sha/.test(SRC), '٢) الـsha بيتكتب في القفل (دليل بداية)');

const sum = SRC.match(/function summaryLine\(st\) \{[^}]*\}/);
ok(!!sum, '٣) فيه سطر ملخص للرقم');
ok(sum && /sha/.test(sum[0]), '٤) سطر الملخص بيقول sha الشجرة — دلوقتي مافيهوش، فالرقم بيطلع من غير دليل', sum && sum[0].slice(0, 160));

const total = SRC.match(/TOTAL checks=[^`]*/);
ok(total && /sha/.test(total[0]), '٥) سطر TOTAL (الرقم الكبير) بيقول sha — دلوقتي لأ', total && total[0].slice(0, 160));

ok(/git rev-parse HEAD[\s\S]{0,8000}git rev-parse HEAD/.test(SRC), '٦) الـsha بيتقرا تاني في آخر الران — مفيش إثبات إن الشجرة ما اتغيّرتش أثناءه');

console.log('\np12-number-needs-tree-proof: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
