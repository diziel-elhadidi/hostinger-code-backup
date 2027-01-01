'use strict';
// BOL-JOINT-SIG-NO-OFFICE-ROUTE (٣٠/١٢/٢٠٢٦): بوابة إقرار التضامن (bol.js:267) بتطلب توقيع السواق، والراوت
//   الوحيد كان من تطبيق السواق (driver.js:341). المكتب لازم يقدر يسجّله بالنيابة بسبب مكتوب + تدقيق.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const B = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok(/BOL-JOINT-SIG-NO-OFFICE-ROUTE/.test(B), '١) البند معلَّم في الكود');
ok(/p\[1\] === 'driver-sign-onbehalf'/.test(B), '٢) الراوت موجود: POST /api/bol/driver-sign-onbehalf');
ok(/BOL_ISSUE_ROLES\.includes\(u\.role\)/.test(B), '٣) الأدوار: نفس أدوار إصدار البوليصة (تشغيل/إدارة)');
ok(/_why\.length < 5/.test(B), '٤) سبب مكتوب ٥ حروف على الأقل إجباري');
ok(/_nm\.length < 2/.test(B), '٥) اسم الموقّع إجباري');
ok(/sign\(_b0\.id, \{ role: 'driver', signerName: _nm, method: 'المكتب بالنيابة' \}/.test(B), '٦) بيسجّل توقيع driver على البوليصة بطريقة «المكتب بالنيابة»');
ok(/bol_driver_sign_onbehalf/.test(B), '٧) التدقيق: مين سجّل + السبب + رقم البوليصة');
ok(/لا توجد بوليصة للنقلة — أصدر البوليصة الأول/.test(B), '٨) مفيش توقيع قبل إصدار البوليصة');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
