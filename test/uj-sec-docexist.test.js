'use strict';
// test/uj-sec-docexist.test.js — بند UJ-SEC-DOCEXIST: أوراكل وجود النقلة في doc-requests.
// قبل: «النقلة غير موجودة» / «هذه النقلة ليست لك» / «هذا المستند ليس تابعًا لهذه النقلة» — ثلاث رسائل
// بتقول للمهاجم النقلة موجودة ولا لأ ومين صاحبها. بعد: رد واحد «الطلب غير متاح» في التلاتة.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'docacl.js'), 'utf8');
const i = S.indexOf("if (p[0] === 'doc-requests')");
const j = S.indexOf('if (method === \'POST\' && p[1] && p[2])', i);
const f = S.slice(i, j > i ? j : i + 4000);
ok(i > 0 && j > i, 'UJ-SEC-DOCEXIST: معالج doc-requests موجود');
ok(!/النقلة غير موجودة/.test(f), 'UJ-SEC-DOCEXIST: رسالة «النقلة غير موجودة» اتشالت');
ok(!/ليست لك/.test(f), 'UJ-SEC-DOCEXIST: رسالة «هذه النقلة ليست لك» اتشالت');
ok(!/ليس تابعًا لهذه النقلة/.test(f), 'UJ-SEC-DOCEXIST: رسالة «هذا المستند ليس تابعًا» اتشالت');
ok(/if \(!op\) throw nf\('الطلب غير متاح'\)/.test(f), 'UJ-SEC-DOCEXIST: نقلة مش موجودة = «الطلب غير متاح»');
ok(/action: 'denied', ip \}\); throw nf\('الطلب غير متاح'\)/.test(f), 'UJ-SEC-DOCEXIST: نقلة مش بتاعتك = نفس الرد (والرفض لسه بيتسجل)');
ok(/if \(!onTripDoc\(op, a\)\) throw nf\('الطلب غير متاح'\)/.test(f), 'UJ-SEC-DOCEXIST: مستند مش تابع = نفس الرد');
ok((f.match(/'الطلب غير متاح'/g) || []).length >= 3, 'UJ-SEC-DOCEXIST: الرد الموحّد مستخدم في التلاتة', String((f.match(/'الطلب غير متاح'/g) || []).length));
console.log((fail ? 'FAIL' : 'OK') + ' uj-sec-docexist — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
