'use strict';
// CANCELLED-TRIP-NOT-FILTERED — server.js: عدّاد نقلات العربية (شاشتين) + تقرير الأسعار المتفق عليها
// الأربعة اللي في نفس الملف (٥-٨ في التصنيف): ١٤٤٣ · ١٤٨٤ · ١٦٨٧ اتفلتروا،
// و٤٣٢٩ (حارس حذف طرف) **مش** بيتفلتر — نقلات ملغاة لسه بتمنع حذف الطرف.
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const lines = src.split('\n');
let fail = 0;
const ok = (c, l) => { if (!c) { fail++; console.log('✗ ' + l); } else console.log('✓ ' + l); };

const truckCounters = lines.filter((l) => /\(SELECT count\(\*\) FROM operations o WHERE o\.truck=t\.code/.test(l));
ok(truckCounters.length === 2, '١) لقيت عدّادين نقلات لكل عربية', truckCounters.length);
ok(truckCounters.every((l) => /opsfilter/.test(l) && /active\('o'\)/.test(l)), '٢) الاتنين بيستبعدوا الملغاة');

const agreed = lines.find((l) => /ifnull\(o\.agreed_price,0\) > 0/.test(l)) || '';
ok(!!agreed, '٣) تقرير الأسعار المتفق عليها موجود');
ok(/opsfilter/.test(agreed) && /active\('o'\)/.test(agreed), '٤) بيستبعد الملغاة');

const delGuard = lines.find((l) => /COUNT\(\*\) c FROM operations WHERE supplier_snap=\?/.test(l)) || '';
ok(!!delGuard, '٥) حارس حذف الطرف موجود');
ok(!/opsfilter/.test(delGuard), '٦) حارس الحذف **مش** مفلتر (نقلة ملغاة لسه بتمنع حذف الطرف) — مقصود');

if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 6/6'); process.exit(0);
