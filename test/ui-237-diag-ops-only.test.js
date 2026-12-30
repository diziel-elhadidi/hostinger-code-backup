'use strict';
// test/ui-237-diag-ops-only.test.js — UI-237
// العيب: أرقام تشخيص داخلية (إجمالي السيرفر مقابل taskstats · ✗ عند عدم التطابق · «سجل آلي» · «بلا حالة»)
// كانت ظاهرة لكل موظف فوق الجدول ومش مفهومة للمستخدم العادي.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf('function canSeeDiag(');
const fn = i > 0 ? SRC.slice(i, i + 400) : '';
ok(!!fn, 'قاعدة «مين يشوف التشخيص» موجودة');
for (const r of ['admin', 'executive', 'ops_mgr', 'operations', 'data']) ok(new RegExp("'" + r + "'").test(fn), 'أدوار التشغيل داخلة: ' + r);
ok(/u\.is_owner/.test(fn), 'المالك داخل دايمًا');

// شارة «السيرفر = العدّاد» (فيها ✗ عند عدم التطابق)
const badge = SRC.slice(SRC.indexOf("عداد تشخيصي: إجمالي السيرفر") - 900, SRC.indexOf("عداد تشخيصي: إجمالي السيرفر"));
ok(badge.length > 300, 'شارة المقارنة موجودة');
ok(/key === 'tasks' && canSeeDiag\(\)/.test(badge), 'شارة المقارنة مقفولة على التشخيص بس');

// «بلا حالة» و«مجموع المجموعة … سجل آلي»
ok(/canSeeDiag\(\) && gap > 0 \? h\('span'/.test(SRC), '«بلا حالة» مقفولة على التشخيص بس');
ok(/canSeeDiag\(\) \? h\('span', \{ class: 'muted', style: 'font-size:\.8em' \}, 'مجموع المجموعة '/.test(SRC), '«مجموع المجموعة … ✓/✗ · سجل آلي» مقفولة على التشخيص بس');

// مفيش حاجة اتشالت: النصوص والأرقام لسه في الكود
for (const t of ['سجل آلي', 'بلا حالة ', 'مجموع المجموعة ', 'عداد تشخيصي: إجمالي السيرفر']) ok(SRC.indexOf(t) > -1, 'النص لسه موجود (اتقفل مش اتشال): ' + t);

// رقم الموظف هو نفسه لسه ظاهر لكل حد — الشريط وشرائح الحالة مش متقفولين
const strip = SRC.indexOf("إجمالي التاب الحالي من /api/taskstats");
ok(strip > 0, 'شريط «الإجمالي» لسه موجود');
const stripLine = SRC.slice(SRC.lastIndexOf('\n', strip) + 1, SRC.indexOf('\n', strip));
ok(!/canSeeDiag/.test(stripLine), 'رقم الموظف نفسه مش متقفل — الشريط ظاهر لكل حد');
ok(/const chips = STL\.filter\(\(s\) => stN\(s\)\)/.test(SRC), 'شرائح حالة المهام لسه ظاهرة لكل حد');

console.log('\nui-237: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
