'use strict';
// test/ui-080.test.js — بند UI-080: خانات الأكواد بقت تبحث بالاسم، مش الموظف يحفظ الكود.
//
// العيب القديم: ٥ شاشات بتطلب من الموظف يكتب كود بإيده (CD-001 · ORD-… · كود العربية) —
// غلطة حرف = خطأ من السيرفر، ومفيش قايمة بأسماء العملاء/الطلبات/العربيات.
// الإصلاح: dzCodePicker(ent, labelOf) بتبني datalist (value = الكود، label = الاسم) من نفس
// بيانات الشاشة (load(ent))، وطبقة الاقتراحات العامة اللي موجودة أصلاً بتفتح البحث العربي عليها.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) الـhelper
ok(/async function dzCodePicker\(ent, labelOf\)/.test(APP), 'UI-080: dzCodePicker موجودة');
ok(/document\.body\.appendChild\(dl\)/.test(APP), 'UI-080: الداتاليست بتتحط في الصفحة (الطبقة العامة بتقراها بالـid)');
ok(/h\('option', \{ value: String\(r\.code \|\| ''\), label:/.test(APP), 'UI-080: كل اختيار = الكود كقيمة والاسم كلابل');
ok(/await load\(ent\)/.test(APP), 'UI-080: القايمة من نفس بيانات الشاشة (load) — مفيش endpoint جديد');

// ٢) الشاشات الخمسة (٨ خانات)
const cases = [
  ['العقود المفتوحة — كود العميل', /dzCodePicker\('parties'[\s\S]{0,200}?list: CP\.id/],
  ['العقود المفتوحة — كود الطلب', /dzCodePicker\('offers'[\s\S]{0,260}?list: OP\.id/],
  ['باقات العملاء — كود العميل', /dzCodePicker\('parties'[\s\S]{0,200}?list: CPP\.id/],
  ['باقات العملاء — نافذة الاشتراك', /list: CPP\.id, placeholder: 'كود العميل'/],
  ['كبار العملاء — كود العميل', /dzCodePicker\('parties'[\s\S]{0,200}?list: KP\.id/],
  ['البالتات — فلتر العميل', /dzCodePicker\('parties'[\s\S]{0,200}?list: PLP\.id/],
  ['البالتات — خروج بالتة', /list: PLP\.id, placeholder: 'كود العميل'/],
  ['تغيير العربية — كود العربية', /dzCodePicker\('trucks'[\s\S]{0,220}?list: TRP\.id/],
];
for (const [name, re] of cases) ok(re.test(APP), 'UI-080: ' + name + ' بقى قايمة بحث بالاسم');

// ٢-ب) ربط العربيات (pageLinks): تفويض المدير بقى اختيار بالاسم، والاسم بيظهر مش الكود
const linksBody = (() => { const i = APP.indexOf('async function pageLinks(main) {'); if (i < 0) return ''; const o = APP.indexOf('{', i); let d = 0, e = -1; for (let k = o; k < APP.length; k++) { const c = APP[k]; if (c === '{') d++; else if (c === '}') { d--; if (!d) { e = k + 1; break; } } } return APP.slice(i, e); })();
ok(linksBody.length > 1000, 'UI-080: pageLinks اتقرأت', linksBody.length);
ok(/dzCodePicker\('parties'[\s\S]{0,600}?askParty/.test(linksBody), 'UI-080: ربط العربيات — تفويض المدير من قايمة الأطراف');
ok(/const askParty = \(title\) => dialog/.test(linksBody), 'UI-080: نافذة التفويض فيها اختيار بالاسم (مش askText)');
ok(!/askText\('كود الطرف\/الحساب المدير:'/.test(linksBody), 'UI-080: خانة كود المدير النصية اتشالت');
ok(/pn\(x\.manager_party \|\| x\.manager_user_id\)/.test(linksBody), 'UI-080: مدير العربية بيتعرض بالاسم مش الكود');

// ٣) مفيش خانة كود قديمة سايبها مكتوبة بإيد لوحدها في الشاشات دي
ok(!/placeholder: 'كود العميل \(CD-001\)'/.test(APP), 'UI-080: خانة «كود العميل (CD-001)» القديمة اتشالت');
ok(!/placeholder: 'كود الطلب \(ORD-\.\.\.\)'/.test(APP), 'UI-080: خانة «كود الطلب (ORD-...)» القديمة اتشالت');
ok(!/placeholder: 'كود العربية', style: 'width:130px'/.test(APP), 'UI-080: خانة «كود العربية» القديمة في أوامر الصيانة اتشالت');

console.log((fail ? 'FAIL' : 'OK') + ' ui-080 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
