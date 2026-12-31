'use strict';
// test/ui-203-landing-visitor-headings.test.js — UI-203
// العيب: عناوين قسم صفحة الهبوط كانت أسماء من ورقة الكتابة («المشكلة / الحل / لمين»)،
// والصفحة نص طويل من غير أرقام ولا دليل يخلي الزائر يتحقق بنفسه.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8')).entries || {};
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const a = SRC.indexOf('function landSections()');
const b = SRC.indexOf('function adSlot(', a);
const sec = a > 0 && b > a ? SRC.slice(a, b) : '';
ok(sec.length > 200, 'قسم صفحة الهبوط موجود', sec.length);

ok(SRC.indexOf('المشكلة / الحل / لمين') === -1, 'عنوان ورقة الكتابة «المشكلة / الحل / لمين» اتشال');
for (const t of ['المشكلة اللي بتواجه أصحاب الشحنات', 'إزاي ديزل بتحلها', 'مين بيستخدم ديزل']) {
  ok(sec.indexOf(t) > -1, 'عنوان بلغة الزائر: «' + t + '»');
}
ok((sec.match(/h\('h2'/g) || []).length >= 3, 'التلاتة عناوين h2 حقيقية مش سطر بولد جوه باراجراف');

// الأرقام محسوبة من بيانات المنصة، مش مكتوبة بإيد
ok(/statRow\(C\)/.test(sec), 'صف الأرقام بيتنادى من القسم');
ok(/EG_GOVS\.length/.test(SRC) && /card\(EG_GOVS\.length/.test(SRC), 'رقم المحافظات محسوب من قايمة المحافظات نفسها');
ok(/card\(C\.steps\.length/.test(SRC), 'رقم الخطوات محسوب من خطوات القسم نفسها');
ok(/dz-stat-v/.test(SRC) && /dz-stat-l/.test(SRC), 'الأرقام بتظهر بليبل تحتها');

// الدليل: روابط لأدوات شغالة، مش كلام
ok(/proofRow\(\)/.test(sec), 'صف الدليل بيتنادى من القسم');
ok(/دليل تقدر تتأكد منه بنفسك/.test(SRC), 'الصفحة بتقول للزائر إيه الدليل');
for (const h of ['/calculator', '/track', '/quote.html']) ok(new RegExp("link\\('" + h.replace(/[/.]/g, '\\$&') + "'").test(SRC), 'دليل قابل للتحقق: ' + h);
ok(/icon\(IC\.check, 14\)/.test(SRC), 'الدليل فيه أيقونة ظاهرة مش نص بس');

// مفيش حاجة اتشالت: التلات محتويات والمميزات والخطوات والأسئلة لسه مكانهم
for (const k of ['C.problem', 'C.solution', 'C.who', 'C.features', 'C.steps', 'C.faq']) ok(sec.indexOf(k) > -1, 'المحتوى لسه معروض: ' + k);

// الترجمة: كل نص جديد له عربي وإنجليزي في القاموس
const ars = Object.values(CAT).map((e) => e.ar);
const ens = Object.values(CAT);
const newTexts = ['المشكلة اللي بتواجه أصحاب الشحنات', 'إزاي ديزل بتحلها', 'مين بيستخدم ديزل',
  'محافظة في شبكة النقل', 'من أسوان لمطروح', 'خطوات من الطلب للتسليم', 'طلب ← مورد ← متابعة',
  'تسجيل دخول لمتابعة الرحلة', 'التتبع برقم الرحلة بس', 'دليل تقدر تتأكد منه بنفسك',
  'تتبع رحلة برقمها', 'اطلب رحلة من غير حساب'];
const noEn = newTexts.filter((t) => { const i = ars.indexOf(t); return i < 0 || !String(ens[i].en || '').trim(); });
ok(noEn.length === 0, 'كل نص ظاهر جديد له عربي/إنجليزي في القاموس', noEn);

console.log('\nui-203: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
