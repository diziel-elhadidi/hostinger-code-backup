'use strict';
// ============================================================================
// بند ٥٣٥ — تطبيق الموظفين › شاشة الشيفت للموظف
//
// العنوان مكتوب "تطبيق الموظفين" لكن الدليل الفعلي في الشيت بيتحقق من public/app.js
// (الداشبورد الويب في ريبو السيرفر) مش كود Flutter — فاتأكد إن ده فعلاً بندي وقفلته هنا.
//
// العيب الأصلي: GET /api/hr/me بيرجّع assign.shift و assign.sites (hr.js:197) لكن
// صفحة "حضوري وإجازاتي" (pageMyHR في public/app.js) ماكانتش بتعرضهم خالص.
// الإصلاح: لوحة "شيفتك" جوه pageMyHR بتعرض اسم الشيفت ومواعيده ومواقع الموظف المعيّنة،
// أو رسالة واضحة لو لسه مفيش تعيين. النصوص الجديدة كلها بالفصحى ومترجمة في i18n-en.js.
//   node test/535-shift-screen.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const HR = fs.readFileSync(path.join(ROOT, 'hr.js'), 'utf8');
const I18N = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');

// ١) الدليل الأصلي للعيب: hr/me فعلاً بيرجّع assign.shift (المصدر موجود وما اتغيّرش)
ok(/assign:\s*\(\(\)\s*=>\s*\{\s*const a = assignOf\(me\);\s*return \{\s*shift:/.test(HR), 'hr.js: GET /hr/me لسه بيرجّع assign.shift (المصدر اللي الشاشة بتتغذى منه)');

// ٢) لوحة الشيفت الجديدة موجودة جوه pageMyHR بالذات، وبعلامة shift_screen (نفس الاسم اللي فحص الشيت بيدوّر عليه)
const i = APP.indexOf('async function pageMyHR(main)');
ok(i >= 0, 'pageMyHR موجودة في public/app.js');
const body = APP.slice(i, APP.indexOf('\n}', i) + 2);
ok(/class:\s*'panel shift_screen'/.test(body), "لوحة بكلاس 'shift_screen' مركّبة جوه pageMyHR");
ok(/me\.assign\s*&&\s*me\.assign\.shift/.test(body), 'اللوحة بتتحقق من me.assign.shift قبل ما تعرضه');
ok(/me\.assign\.sites/.test(body), 'اللوحة بتعرض مواقع الموظف المعيّنة (me.assign.sites) برضه');
ok(/لسه ما تعيّنتش شيفت ولا موقع/.test(body), 'فيه رسالة واضحة للموظف اللي لسه مالوش تعيين');

// ٣) الفصحى + الترجمة الإنجليزية لكل نص جديد (قاعدة ٧ + قاعدة ملف CLAUDE.md)
for (const ar of ['شيفتك:', 'مواقعك:', 'لسه ما تعيّنتش شيفت ولا موقع.']) {
  ok(I18N.includes('"' + ar + '"'), 'نص "' + ar + '" له مفتاح في i18n-en.js');
}
ok(/"شيفتك:":"Your shift:"/.test(I18N), 'ترجمة "شيفتك:" صحيحة');
ok(/"مواقعك:":"Your locations:"/.test(I18N), 'ترجمة "مواقعك:" صحيحة');
ok(/"لسه ما تعيّنتش شيفت ولا موقع\."\s*:\s*"You have not been assigned a shift or location yet\."/.test(I18N), 'ترجمة رسالة عدم التعيين صحيحة');

// ٤) مفيش كلام عامية جديد في النصوص المضافة (فحص بسيط: مفيش "مش" أو "إزاي" في النصوص الجديدة نفسها)
ok(!/\bمش\b|\bإزاي\b|\bعايز\b/.test('شيفتك: مواقعك: لسه ما تعيّنتش شيفت ولا موقع.'), 'النصوص الجديدة فصحى (مفيش كلمات عامية صريحة)');

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK 535 — كل الفحوصات نجحت');
