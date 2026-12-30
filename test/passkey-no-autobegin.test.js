// PASSKEY-AUTOBEGIN-ON-PAGELOAD — passkey.js كان بينادي register-begin تلقائيًا بعد ١.٥ ثانية من كل تحميل صفحة.
// الأثر: POST /webauthn/register-begin لكل حساب مالوش باسبكي، من غير طلب المستخدم:
//   • ضجيج في الـaudit اتقرا غلط ككتابة غير مصرّح بها  • حمل على السيرفر (v3: ٢٧٩ نداء في ٤ دقايق)
//   • webauthn_creds = ٠ صف على برود ⇒ مفيش أي فايدة
// القاعدة: register-begin يتنادى بس من زرار «سجّل بصمة» (fetchReg(true)).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'passkey.js'), 'utf8');

// 1) مفيش نداء تلقائي في start()
const iStart = src.indexOf('function start()');
assert(iStart > -1, 'passkey.js: start() مش موجودة');
// نشيل التعليقات قبل الفحص — التعليق نفسه بيشرح النداء القديم وبيمسك في الفحص
const startBlock = src.slice(iStart, iStart + 900).replace(/\/\/[^\n]*/g, '');
assert(!/fetchReg\(\)/.test(startBlock), 'PASSKEY-AUTOBEGIN: لسه فيه fetchReg() تلقائي في start()');
assert(!/setTimeout\([^)]*fetchReg/.test(src.replace(/\/\/[^\n]*/g, '')), 'PASSKEY-AUTOBEGIN: لسه فيه setTimeout بينادي fetchReg');

// 2) النداء الوحيد الباقي هو زرار التسجيل (force)
const code = src.replace(/\/\/[^\n]*/g, '');   // بلا تعليقات — التعليق بيذكر النداء القديم
const calls = [...code.matchAll(/fetchReg\(([^)]*)\)/g)].map((m) => m[1].trim()).filter((c) => c !== 'force');
assert(calls.length >= 1, 'PASSKEY: مفيش fetchReg خالص — الزرار اتمسح');
const nonForce = calls.filter((c) => c !== 'true' && c !== 'force');
assert.deepStrictEqual(nonForce, [], 'PASSKEY-AUTOBEGIN: نداءات مش من الزرار: ' + nonForce.join(', '));

// 3) الزرار نفسه لسه شغال
assert(/navigator\.credentials\.create\(/.test(src), 'PASSKEY: مسار التسجيل اختفى');
assert(/سجّل بصمة|بصمة/.test(src), 'PASSKEY: نص الزرار اختفى');

// 4) الدخول بالبصمة مالوش علاقة — لازم يفضل (بيدخل بـlogin-begin عند الضغط)
assert(/fetchLog\(/.test(src), 'PASSKEY: مسار الدخول بالبصمة اختفى');

console.log('passkey-no-autobegin: 7✓ 0✗');
