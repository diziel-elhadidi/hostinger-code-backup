'use strict';
// CANCELLED-TRIP-NOT-FILTERED — licinput.js: عدّاد نقلات كل عربية
const fs = require('fs'); const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'licinput.js'), 'utf8');
const line = src.split('\n').find((l) => /SELECT count\(\*\) FROM operations o WHERE o\.truck=t\.code/.test(l)) || '';
let fail = 0;
const ok = (c, l) => { if (!c) { fail++; console.log('✗ CANCELLED-TRIP-NOT-FILTERED: ' + l); } else console.log('✓ CANCELLED-TRIP-NOT-FILTERED: ' + l); };
ok(/SELECT count\(\*\) FROM operations o/.test(line), '١) العدّاد موجود');
ok(/opsfilter/.test(line) && /active\('o'\)/.test(line), '٢) بيستبعد الملغاة');
ok(/is_test/.test(line), '٣) استبعاد التيست لسه شغال');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 3/3'); process.exit(0);
