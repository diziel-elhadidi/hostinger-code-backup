'use strict';
// ============================================================================
// test/ui-023.test.cjs — UI-023: خطوة كود التحقق في /join
//   العيب: بعد إنشاء الحساب اللي محتاج تأكيد إيميل، الصفحة كانت بتقف — مفيش مكان يكتب فيه الكود
//   ومفيش زرار تأكيد، فالمسجّل مايكملش.
//   الإصلاح: a2d5d49. الدليل: على 41acb0dd بيفشل، على a2d5d49 بيعدي.
//   (فحص مصدر: صفحة ثابتة — مفيش سلوك سيرفر يتقاس.)
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const J = fs.readFileSync(path.join(__dirname, '..', 'public', 'join.html'), 'utf8');

ok(/id="otp"/.test(J), 'UI-023: بلوك كود التحقق موجود في الصفحة', null);
ok(/id="otpcode"/.test(J) && /maxlength="6"/.test(J), 'UI-023: خانة الكود ٦ أرقام', null);
ok(/id="otpgo"/.test(J) && /أكّد/.test(J), 'UI-023: زرار تأكيد موجود', null);
ok(/id="otpresend"/.test(J) && /ابعته تاني/.test(J), 'UI-023: زرار إعادة الإرسال موجود', null);
ok(/\/api\/login/.test(J) && /otp: v/.test(J), 'UI-023: الكود بيتبعت للسيرفر في طلب الدخول', null);
ok(/need_email_otp/.test(J), 'UI-023: الصفحة بتتعامل مع رد السيرفر اللي بيطلب كود', null);
ok(/v\.length !== 6/.test(J), 'UI-023: تحقق طول الكود قبل الإرسال', null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
