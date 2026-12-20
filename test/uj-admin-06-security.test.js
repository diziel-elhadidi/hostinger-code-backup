'use strict';
// UJ-ADMIN-06 (بند ٥٣) — الأمان والأجهزة.
// الحكم: شاشة أمان واحدة للمدير: صحة الحماية + الأجهزة/الجلسات + الإغلاق الطارئ،
// والإغلاق الطارئ بكلمة سر وسبب وتدقيق، وللمالك بس.
const fs = require('node:fs'), path = require('node:path');
const CODE = process.env.DZ_CODE || path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(CODE, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(CODE, 'public/app.js'), 'utf8');
let pass = 0, fail = 0;
const chk = (n, c, x) => { if (c) { pass++; console.log('OK   ' + n); } else { fail++; console.log('FAIL ' + n + '  ' + (x || '')); } };

chk('1. صفحة security موجودة', /function pageSecurity/.test(APP));
chk('2. الشاشة في قايمة الإدارة', /'security'/.test(APP));
chk('3. الشاشة للمدير بس', /k === 'security' \? m\.user\.role === 'admin'/.test(APP));
chk('4. الشاشة بتترسم في الراوتر', /k === 'security'[^\n]{0,80}pageSecurity\(main\)/.test(APP));
chk('5. مسار lockdown موجود', /p\[0\] === 'lockdown'/.test(SRV));
chk('6. المالك بس اللي يشغّله', /isLockOwner\(u\)/.test(SRV));
chk('7. الإغلاق محتاج كلمة سر', /lockdown'\)[\s\S]{0,400}reauth\(u, b\)/.test(SRV));
chk('8. لازم سبب مكتوب', /اكتب سبب الإغلاق/.test(SRV));
chk('9. الإغلاق بيتسجل في التدقيق', /'lockdown_on'/.test(SRV) && /'lockdown_off'/.test(SRV));
chk('10. الإغلاق بيمنع الكتابة من غير المالك', /وضع الإغلاق الطارئ/.test(SRV));
chk('11. قايمة الجلسات/الأجهزة متاحة للمدير', /p\[0\] === 'sessions'/.test(SRV));
chk('12. سجل أجهزة المالك (اعتماد/رفض/إلغاء)', /reg-approve/.test(SRV) && /reg-revoke/.test(SRV));
chk('13. التحقق بخطوتين على الشاشة', /twofa|totp/i.test(APP));

console.log('\nRESULT ' + (fail ? 'NO' : 'YES') + ' pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
