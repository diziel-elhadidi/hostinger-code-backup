'use strict';
// CANCELLED-TRIP-NOT-FILTERED — opsagents.js: طلبات من غير عربية
const fs = require('fs'); const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'opsagents.js'), 'utf8');
const line = src.split('\n').find((l) => /TRIM\(o\.truck\) = ''/.test(l)) || '';
let fail = 0;
const ok = (c, l) => { if (!c) { fail++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
ok(/FROM operations o/.test(line), '١) استعلام طلبات الإسناد موجود');
ok(/opsfilter/.test(line) && /active\('o'\)/.test(line), '٢) بيستبعد الملغاة');
ok(/TRIM\(o\.truck\) = ''/.test(line), '٣) شرط من غير عربية لسه شغال');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 3/3'); process.exit(0);
