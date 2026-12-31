'use strict';
// ============================================================================
// test/def-001-depts-shows-all-entities.test.js — DEF-001 · UI-059 (٣١ ديسمبر ٢٠٢٦)
//
// العيب: شاشة «الأقسام» بتعرض ١٢ قسم تنظيمي بس، ومفيش scroll — فـ١٧ كيان من ٢٩ مالهمش أي ظهور
//   ولا حتى حالة «بلا شاشة». المستخدم بيشوف جزء ويفتكر إنه كل حاجة.
//
// الإصلاح: (١) القايمة بقت بتسكرول، (٢) قسم جديد «كل الكيانات» بيعرض **كل** كيان من meta
//   (مش قايمة مكتوبة بالإيد) ومعاه لينك لشاشته أو شارة «بلا شاشة»، والعدّ ظاهر فوقه.
//
//   node test/def-001-depts-shows-all-entities.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const DEC = fs.readFileSync(path.join(ROOT, 'public/declog.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const M = require(path.join(ROOT, 'meta'));

// ١) القايمة بتسكرول (العيب الأصلي: scrollHeight=720 مفيش scroll)
ok(/\.dz-dept\{[^}]*max-height:70vh[^}]*overflow-y:auto/.test(DEC), '١) قايمة الأقسام بقت بتسكرول (max-height + overflow)');
ok(/\.dz-ent\{[^}]*overflow-y:auto/.test(DEC), '١) قايمة الكيانات بقت بتسكرول');

// ٢) قسم «كل الكيانات» بيقرا من meta مش من قايمة مكتوبة بالإيد
ok(/S\.meta\.entities/.test(DEC), '٢) الشاشة بتقرا الكيانات من S.meta.entities');
ok(/كل الكيانات/.test(DEC), '٢) القسم اسمه «كل الكيانات»');
ok(/بلا شاشة/.test(DEC), '٢) الكيان اللي مالوش شاشة بيتقال عليه «بلا شاشة» بالنص');
ok(/window\.DZ_NAV_KEYS/.test(APP), '٢) app.js بيصدّر مفاتيح الشاشات المتاحة');
ok(/navKeys\.indexOf\(k\) >= 0/.test(DEC), '٢) الحكم من مفاتيح الشاشات نفسها مش من قايمة تانية');
// ٢-ب) الكيانات اللي شاشتها بمفتاح تاني: الأطراف (clients/suppliers) · الضرائب (tax) · مسحوبات الشركاء (مسار مباشر)
ok(/SCREEN_AS = \{ parties: \['clients', 'suppliers'\], tax_payments: \['tax'\], partner_withdrawals: \['partner_withdrawals'\] \}/.test(DEC), '٢-ب) خريطة الشاشات البديلة موجودة (parties · tax_payments · partner_withdrawals)');
ok(/var withScr = keys\.filter\(hasScr\)/.test(DEC), '٢-ب) العدّ بيستخدم نفس الحكم');

// ٣) العدّ ظاهر: كل الكيانات / اللي ليه شاشة / اللي بلا شاشة
ok(/keys\.length \+ ' كيان · '/.test(DEC) && /بلا شاشة'/.test(DEC), '٣) العدّ ظاهر على الشاشة');

// ٤) الأرقام من meta الحقيقي: كل الكيانات بتظهر، والـ٧ اللي بلا مدخل بيتحسبوا
const all = Object.keys(M.entities || {});
ok(all.length >= 25, '٤) meta فيه كيانات كفاية (٢٩)', all.length);
const noNav = ['tax_payments', 'partner_distributions', 'partner_withdrawals', 'project_members', 'advisor_deadlines', 'transport_plans', 'driver_moves'];
const inMeta = noNav.filter((k) => all.indexOf(k) >= 0);
ok(inMeta.length === noNav.length, '٤) الـ٧ «بلا شاشة» كلهم موجودين في meta فبيظهروا في القايمة', { meta: inMeta.length, want: noNav.length });

// ٥) مفيش كسر: الشاشة القديمة (أقسام + KPI + لينك خطط القسم) لسه موجودة
ok(/depts-overview/.test(DEC), '٥) بيانات الأقسام لسه من نفس المسار');
ok(/خطط القسم/.test(DEC), '٥) لينكات شاشة الأقسام لسه موجودة');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
