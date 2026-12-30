'use strict';
// CANCELLED-TRIP-NOT-FILTERED — metrics.js: مؤشرات التشغيل في فترة
const fs = require('fs'); const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'metrics.js'), 'utf8');
const line = src.split('\n').find((l) => /FROM operations o LEFT JOIN offers f ON f\.code=o\.offer/.test(l)) || '';
let fail = 0;
const ok = (c, l) => { if (!c) { fail++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
ok(/FROM operations o/.test(line), '١) استعلام المؤشرات موجود');
ok(/opsfilter/.test(line) && /active\('o'\)/.test(line), '٢) بيستبعد الملغاة');
ok(/BETWEEN date\(\?\) AND date\(\?\)/.test(line), '٣) فلتر الفترة لسه شغال');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 3/3'); process.exit(0);
