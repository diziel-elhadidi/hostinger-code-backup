'use strict';
// DELIVERY-GATE-REQUIRES-FULL-SETTLEMENT-BEFORE-POD (٣٠/١٢/٢٠٢٦): التحصيل كان ممنوع كله قبل POD، والـPOD بعد التسليم،
//   والتسليم ممنوع قبل القفل ⇒ دورة مقفولة. بقى مسموح لحد (عربون + بعد التحميل) بدون POD.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/DELIVERY-GATE-REQUIRES-FULL-SETTLEMENT-BEFORE-POD/.test(S), '١) البند معلَّم');
ok(!/if \(!existing && isCl && !o\._pod\) throw bad\(/.test(S), '٢) مفيش منع مطلق للتحصيل قبل POD');
ok(/_cap = Math\.round\(\(\(\+o\.client_price \|\| 0\) \* \(\(\+_ps\[0\] \|\| 0\) \+ \(\+_ps\[1\] \|\| 0\)\) \/ 100/.test(S), '٣) السقف = (عربون + بعد التحميل) من سعر العميل');
ok(/_new > _cap \+ 0\.009/.test(S), '٤) المنع بقى لما التحصيل يعدي السقف');
ok(/الباقي بعد رفع POD/.test(S), '٥) الرسالة بتقول الباقي بعد POD');
ok(/if \(!existing && isCl && !o\._pod\) \{/.test(S), '٦) الشرط لسه مربوط بغياب POD بس مش بمنع كامل');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
