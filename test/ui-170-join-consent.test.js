// UI-170 — صفحة الانضمام /join?c= كانت بتسجّل من غير أي موافقة على الشروط وسياسة الخصوصية.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

const s = R('join.html');

// 1) الخانة موجودة وإجبارية وجوه الفورم
assert(/<input type="checkbox" id="terms" required/.test(s), 'UI-170: خانة الموافقة مش موجودة أو مش إجبارية');
const iForm = s.indexOf('<form id="f"');
const iBox = s.indexOf('id="terms"');
const iEnd = s.indexOf('</form>', iForm);
assert(iBox > iForm && iBox < iEnd, 'UI-170: خانة الموافقة بره الفورم');

// 2) اللينكين للشروط والخصوصية
assert(/href="\/terms"/.test(s), 'UI-170: مفيش لينك الشروط');
assert(/href="\/privacy"/.test(s), 'UI-170: مفيش لينك الخصوصية');

// 3) الخانة قبل زرار الإنشاء (الموافقة قبل الإرسال)
assert(iBox < s.indexOf('id="go"'), 'UI-170: خانة الموافقة بعد زرار الإنشاء');

// 4) خانة التسويق الاختيارية لسه اختيارية (مش اتلخبطت مع الإجبارية)
assert(/id="marketing" style="width:auto;margin-top:3px">/.test(s), 'UI-170: خانة التسويق اتغيرت');
assert(!/id="marketing"[^>]*required/.test(s), 'UI-170: خانة التسويق بقت إجبارية');

console.log('ui-170-join-consent: 7✓ 0✗');

// UI-170 (الجزء التاني): المورد بيسجّل من غير حساب، والدخول بكود الإيميل (onboard.js:269).
// الصفحة لازم تقول ده — كانت بتقول «هنتواصل معاك بعد المراجعة» وبس.
const onboard = fs.readFileSync(path.join(__dirname, '..', 'onboard.js'), 'utf8');
assert(/الدخول بكود الإيميل/.test(onboard), 'UI-170: آلية الدخول للمورد اتغيرت في onboard.js — راجع النص');
assert(/بكود بيوصلك على إيميلك/.test(s), 'UI-170: الصفحة مش بتقول للمورد إزاي هيدخل');
assert(/مفيش كلمة مرور/.test(s), 'UI-170: الصفحة مش بتقول إن مفيش كلمة مرور');
console.log('ui-170-supplier-login: 10✓ 0✗');
