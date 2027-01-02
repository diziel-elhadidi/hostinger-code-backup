'use strict';
// BOL-NO-NOT-STORED — الإصدار كان بيكتب في bols بس، والنقلة مالهاش أثر
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
console.log('\n=== ١) علامة الإصدار على النقلة');
ok(/UPDATE operations SET waybill_status=\? WHERE code=\?/.test(src), 'issue بيكتب waybill_status على النقلة');
ok(/run\('صادرة'/.test(src), 'القيمة «صادرة»');
ok(/client_bol_no \*\*مالوش علاقة\*\*/.test(src), 'تعليق صريح: client_bol_no مالوش علاقة');
console.log('\n=== ٢) التوقيع بيقبل كود النقلة');
ok(/const getByOp = /.test(src), 'getByOp موجودة');
ok(/getByNo\(_key\) \|\| getByOp\(_key\)/.test(src), 'راut التوقيع بيجرب رقم البوليصة وبعدها كود النقلة');
console.log('\n=== ٣) المصدر الوحيد للرقم');
ok(!/UPDATE operations SET[^;]*bol_no/i.test(src), 'مفيش كتابة رقم البوليصة على النقلة (المصدر bols)');
console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
