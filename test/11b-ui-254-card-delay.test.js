'use strict';
// test/11b-ui-254-card-delay.test.js — UI-254 (دفعة ١١-ب)
// العيب: كارت النقلة بيعرض العميل والخط والتاريخ بس — مفيش مؤشر تأخير عن ميعاد التحميل/التسليم ولا ترتيب بالأخطر.
// الإصلاح: شارة «متأخر X يوم» / «مستحق النهاردة» على الكارت، والقايمة بتترتب بالأخطر (المتأخر الأول).
// ملاحظة: «الموقع متوقف من X دقيقة» محتاج حقل عمر آخر موقع على صف النقلة من السيرفر (مش موجود) — مسجل في التقرير.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

ok(/const lateDays = \(o\) => \{/.test(SRC), 'دالة حساب التأخير موجودة');
ok(/if \(\['تم التسليم', 'مقفلة مالياً', 'ملغاة'\]\.includes\(String\(o\.status \|\| ''\)\)\) return null;/.test(SRC), 'النقلات المنتهية مش بتتحسب متأخرة');
ok(/const due = o\.delivery_date \|\| o\.start_date;/.test(SRC), 'المرجع ميعاد التسليم وإلا التحميل');
ok(/const lateBadge = \(o\) => \{/.test(SRC), 'شارة التأخير موجودة');
ok(/lateBadge\(o\),/.test(SRC), 'الشارة متركّبة على كارت النقلة');
ok(/'متأخر ' \+ d \+ ' يوم'/.test(SRC), 'نص «متأخر X يوم»');
ok(/'مستحق النهاردة'/.test(SRC), 'نص «مستحق النهاردة»');
ok(/return out\.slice\(\)\.sort\(\(a, b\) => sev\(b\) - sev\(a\)\);/.test(SRC), 'القايمة بتترتب بالأخطر (المتأخر الأول)');

// الدالة نفسها: سلوك
const iA = SRC.indexOf('const lateDays = (o) => {');
const iB = SRC.indexOf('const lateBadge = (o) => {', iA);
const body = SRC.slice(iA, iB);
const mk = new Function('key', 'todayISO', body + '\nreturn lateDays;')('operations', () => '2026-12-25');
ok(mk({ status: 'في الطريق', delivery_date: '2026-12-20' }) === 5, 'متأخر ٥ أيام', mk({ status: 'في الطريق', delivery_date: '2026-12-20' }));
ok(mk({ status: 'في الطريق', delivery_date: '2026-12-25' }) === 0, 'مستحق النهاردة = ٠', mk({ status: 'في الطريق', delivery_date: '2026-12-25' }));
ok(mk({ status: 'في الطريق', delivery_date: '2026-12-28' }) === null, 'لسه في الميعاد = مفيش شارة');
ok(mk({ status: 'تم التسليم', delivery_date: '2026-12-01' }) === null, 'تم التسليم = مفيش شارة');
ok(mk({ status: 'في الطريق' }) === null, 'من غير تاريخ = مفيش شارة');

console.log('\n11b-ui-254: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
