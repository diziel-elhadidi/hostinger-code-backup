'use strict';
// CANCELLED-TRIP-NOT-FILTERED — linking.js: مجموع العُهد المربوطة بعربية
const fs = require('fs'); const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'linking.js'), 'utf8');
const line = src.split('\n').find((l) => /SUM\(amount\),0\) s FROM custody/.test(l)) || '';
let fail = 0;
const ok = (c, l) => { if (!c) { fail++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
ok(/FROM custody/.test(line), '١) استعلام العُهد موجود');
ok(/opsfilter/.test(line) && /active\(/.test(line), '٢) بيستبعد النقلات الملغاة');
ok(/truck=\?/.test(line), '٣) الفلتر جوه الاستعلام الفرعي مش على النتيجة');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 3/3'); process.exit(0);
