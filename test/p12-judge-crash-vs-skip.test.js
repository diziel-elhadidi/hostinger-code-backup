'use strict';
// p12-judge-crash-vs-skip.test.js — بند الشيت HARNESS-COUNTS-CRASH-AS-SKIP (P12)
// البند: run-all كان بيعتبر exit code 2 = SKIP، وregression.test.js بيموت بـexit(2) بعد CRASH،
// فانهيار بيتحسب «متخطّى». التيست ده بيقيس الحكم نفسه (test/_marks.js) على مدخلات مصنوعة —
// يعني بيحكم على الحاكم، مش على كود المنتج.
const M = require('./_marks');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) exit 2 من غير كلمة SKIP = انهيار، مش تخطّي
const crash = M.judge('Error: res is not defined\n    at truckmaint.js:101\n', 2);
ok(crash.status === 'CRASH', '١) خروج ٢ من غير «SKIP» ⇒ CRASH (مش SKIP)', crash);

// ٢) exit 2 مع SKIP مكتوب = تخطّي حقيقي
const skip = M.judge('SKIP: 127.0.0.1 محجوب في البيئة\n', 2);
ok(skip.status === 'SKIP', '٢) خروج ٢ مع «SKIP» مكتوب ⇒ SKIP', skip);

// ٣) خروج ٢ وطبع علامات نجاح = انهيار برضه (الانهيار بياكل الدليل)
const crashAfterPass = M.judge('✓ فحص\n✓ فحص\n', 2);
ok(crashAfterPass.status === 'CRASH', '٣) خروج ٢ بعد علامات نجاح ⇒ CRASH (النزيف بعد العدّ مايتحسبش نجاح)', crashAfterPass);

// ٤) صفر فحص = مش نجاح
const empty = M.judge('كله تمام\n', 0);
ok(empty.status === 'FAIL' && empty.why === 'no-verdict', '٤) خروج ٠ من غير أي دليل ⇒ FAIL no-verdict (مش نجاح)', empty);

// ٥) SKIP مش دليل نجاح لو التيست خرج ٠ وكتب SKIP بس
const skip0 = M.judge('SKIP: مش قادر أوصل\n', 0);
ok(skip0.status === 'FAIL', '٥) «SKIP» بخروج ٠ ⇒ FAIL (التخطّي مش دليل)', skip0);

console.log('\np12-judge-crash-vs-skip: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
