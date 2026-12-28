'use strict';
// test/signup-email-rules.test.js — SIGNUP-EMAIL-RULES
// القاعدة: الإيميل اختياري لتسجيل العميل والشريك · إجباري للموظفين · كود الدخول بالإيميل بس ·
// واللي من غير إيميل حسابه يستنى اعتماد الأدمن.
// الاختبار يثبت الأربع قواعد من المصدر (onboard.js · server.js).
const fs = require('node:fs'), path = require('node:path');
const ONB = fs.readFileSync(path.join(__dirname, '..', 'onboard.js'), 'utf8');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) الإيميل مش إجباري في التسجيل: بيتقري اختياريًا ومافيش رفض عند غيابه
ok(/const email = String\(b\.email \|\| ''\)\.trim\(\)/.test(ONB), 'الإيميل في التسجيل بيتقري اختياريًا (b.email || "")');

// ٢) من غير إيميل: الحساب «بانتظار الموافقة» + تدقيق signup_no_email + رد no_email
ok(/if \(!email\)[\s\S]{0,400}signup_no_email/.test(ONB), 'مسار من غير إيميل بيسجل signup_no_email في التدقيق');
ok(/no_email:\s*true/.test(ONB), 'الرد بيرجّع no_email: true (الواجهة تعرف إنه مستني اعتماد)');

// ٣) كود الدخول/التأكيد بالإيميل بس
ok(/emailauth'\)\.issueAndDeliver|emailauth\)\.issueAndDeliver/.test(ONB), 'كود التأكيد بيتبعت من emailauth (إيميل)');

// ٤) تفعيل حساب البوابة مستحيل من غير إيميل صحيح
ok(/حساب البوابة محتاج إيميل صحيح/.test(ONB), 'تفعيل البوابة بيرفض من غير إيميل صحيح (UJ-AUTH-07)');
ok(/UJ-AUTH-07/.test(ONB), 'التعليق بيسمّي البند UJ-AUTH-07');

// ٥) الموظف إيميله إجباري
ok(/staffRole\(u\.role\)[\s\S]{0,160}!String\(u\.email \|\| ''\)\.trim\(\)/.test(SRV), 'الموظف من غير إيميل بيتوقف عند الدخول (server.js)');

console.log('\n' + pass + ' ok · ' + fail + ' failed');
process.exit(fail ? 1 : 0);
