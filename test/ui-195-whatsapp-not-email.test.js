'use strict';
// UI-195: زرار «أرسل على واتساب» بيفتح واتساب فعلًا — مش mailto.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const hw = fs.readFileSync(path.join(__dirname, '..', 'public', 'how-we-work.html'), 'utf8');
console.log('UI-195 — واتساب مش إيميل');
t(hw.indexOf('wa.me') < hw.indexOf("window.location.href='mailto:"), 'الواتساب بيحاول الأول، والإيميل بديل بعد كده بس');
t(/https:\/\/wa\.me\//.test(hw), 'بيستخدم wa.me');
t(/emergency_whatsapp\|\|j\.company_phone/.test(hw), 'بيجيب رقم الواتساب من إعدادات الموقع نفسها');
t(/أرسل التأهيل على الإيميل/.test(hw), 'لو مفيش رقم: الزرار بيقول «إيميل» بصراحة');
t(/mailto:diziel\.eg@gmail\.com/.test(hw), 'بديل الإيميل هو العنوان اللي كان شغّال أصلًا (مش عنوان غير متأكد)');
t(!/info@diziel\.com/.test(hw), 'مفيش عنوان اتصال غير متأكد فينشر على صفحة عامة');
t(/qf-note/.test(hw), 'ملاحظة الفورم بتتغير مع طريقة الإرسال الفعلية');
t(/واتساب/.test(hw), 'الكلام عن واتساب لسه موجود (مفيش ميزة اتشالت)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
