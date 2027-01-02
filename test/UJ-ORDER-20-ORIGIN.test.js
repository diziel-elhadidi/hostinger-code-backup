'use strict';
// UJ-ORDER-20 — مصدر الطلب (وكيل / مالك / عميل / تشغيل) على شاشة العمليات.
// البند مش كتابة: requester_role بيتكتب من orgteam.js:stampRequester. الناقص هو التصنيف والعرض.
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const of = fs.readFileSync(path.join(R, 'orderflow.js'), 'utf8');
const ui = fs.readFileSync(path.join(R, 'public', 'orderflow.js'), 'utf8');

// بناخد الدالة المنشورة نفسها من الملف ونشغّلها — مش نسخة مكتوبة في التيست
const start = of.indexOf('const ORIGIN_ROLES');
const end = of.indexOf('function brief(r, extra) {');
const src = start >= 0 && end > start ? of.slice(start, end) : '';
let originOf = () => ({ key: 'MISSING' });
if (src) { originOf = new Function(src + '\nreturn originOf;')(); }

console.log('\n=== ١) القاعدة واحدة في مكان واحد');
ok(/const ORIGIN_ROLES/.test(of), 'ORIGIN_ROLES + originOf في orderflow.js');
ok((of.match(/function originOf\(/g) || []).length === 1, 'نسخة واحدة بس من originOf');
ok(/origin: originOf\(r\)/.test(of), 'brief بيحط origin على صف الطابور');
ok(/originOf \}/.test(of) || /originOf\s*\}/.test(of), 'originOf متصدّرة من الموديول');

console.log('\n=== ٢) المصدر الحقيقي: requester_role');
ok(JSON.stringify(originOf({ requester_role: 'agent' })) === JSON.stringify({ key: 'agent', label: 'وكيل', from: 'requester_role', party: null }), "requester_role='agent' ⇒ وكيل", originOf({ requester_role: 'agent' }));
ok(originOf({ requester_role: 'owner' }).label === 'مالك', "requester_role='owner' ⇒ مالك");
ok(originOf({ requester_role: 'client' }).label === 'عميل', "requester_role='client' ⇒ عميل");
ok(originOf({ requester_role: 'agent', requester_party: 'AG-9' }).party === 'AG-9', 'requester_party بيتنقل مع التصنيف');

console.log('\n=== ٣) الصفوف القديمة: اشتقاق من source');
ok(originOf({ requester_role: null, source: 'تطبيق (وكيل)' }).key === 'agent', "NULL + source='تطبيق (وكيل)' ⇒ وكيل");
ok(originOf({ requester_role: '', source: 'تطبيق (مالك)' }).key === 'owner', "فاضي + source='تطبيق (مالك)' ⇒ مالك");

console.log('\n=== ٤) الضابط السالب: المكتب مش وكيل');
const office = originOf({ requester_role: null, source: 'موظف' });
ok(office.key === 'ops' && office.label === 'تشغيل', 'طلب من المكتب ⇒ تشغيل', office);
ok(office.from === 'source', 'المكتب مصدره علامة معروفة (from=source)');

console.log('\n=== ٤-ب) اللي مش عارفين مصدره: «غير محدد» صريح — مش مكتب بالسكوت');
const blank = originOf({});
ok(blank.key === 'unknown' && blank.label === 'غير محدد', 'صف بلا requester_role وبلا source ⇒ غير محدد', blank);
ok(blank.from === 'unknown', 'from=unknown (مش default/تشغيل)');
ok(originOf({ requester_role: null, source: 'تطبيق' }).key === 'unknown', "'تطبيق' لوحده بلا دور ⇒ غير محدد (مش مكتب ومش وكيل)");
ok(originOf({ requester_role: null, source: 'حاجة غريبة' }).key === 'unknown', 'مصدر مش معروف ⇒ غير محدد');
ok(/origin_unknown/.test(of) && /r\.origin\.from === 'unknown'/.test(of), 'الغير محدد بيتعدّ على الطابور (origin_unknown) — ظاهر في التقرير');

console.log('\n=== ٥) الشارة على الشاشة');
ok(/r\.origin && r\.origin\.key !== 'ops'/.test(ui), 'الشارة بتترسم من origin');
ok(/r\.origin\.label/.test(ui), 'نص الشارة = label (وكيل/مالك/عميل)');
ok((ui.match(/dz-origin/g) || []).length === 0, 'مفيش كلاس/تصميم جديد — badge الموجود');
ok(!/orderBy|sort\(/.test(ui.slice(ui.indexOf("h('td', {}, r.route"), ui.indexOf("h('td', {}, r.route") + 40)), 'مفيش إعادة ترتيب للأعمدة');

console.log('\n=== ٦) الفلتر (٦٣ تيست / ٥٥ برود صفوف NULL ⇒ الـfallback هو المسار الأساسي)');
ok(/originPick\[q\.key\]/.test(ui), 'الفلتر حالة لكل طابور');
ok(/r\.origin && r\.origin\.key\) \|\| 'unknown'/.test(ui), 'الفلتر بيفلتر على origin مش على العمود الخام');
ok(/\['unknown', 'غير محدد'\]/.test(ui), '«غير محدد» قيمة في الفلتر نفسه');
ok(/\['agent', 'وكيل'\]/.test(ui) && /\['owner', 'مالك'\]/.test(ui) && /\['client', 'عميل'\]/.test(ui), 'وكيل · مالك · عميل في الفلتر');
ok(/shown\.length \+ ' \/ ' \+ q\.count/.test(ui), 'العدّاد بيعرض المعروض/الإجمالي');
ok(/pick \? 'مفيش طلبات بالمصدر ده\.'/.test(ui), 'فلتر فاضي ⇒ رسالة واضحة');

console.log('\n' + (FAILS.length ? '✗ فشل ' + FAILS.length + ' / نجح ' + PASS : '✓ كله نجح — ' + PASS + ' فحص'));
process.exit(FAILS.length ? 1 : 0);
