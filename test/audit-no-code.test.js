'use strict';
// test/audit-no-code.test.js — AUDIT-NO-CODE
const fs = require('fs');
const path = require('path');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const lines = src.split('\n');
const idx = lines.findIndex((l) => /offer_unit_normalized/.test(l));
ok(idx >= 0, '١) تسجيل تحويل الوحدة موجود');
const seg = lines.slice(Math.max(0, idx - 4), idx + 3).join(' ');
ok(/after = \(code\)/.test(seg), '٢) التسجيل بقى في after(code)', seg.slice(0, 60));
ok(/offer_unit_normalized[\s\S]{0,160}\bcode\b/.test(seg), '٣) الكود بيتبعت للتسجيل مش فاضي', seg.slice(0, 70));
ok(!/offer_unit_normalized', 'offers', \(existing && existing\.code\) \|\| ''/.test(src), '٤) مابقاش يكتب كود فاضي قبل التوليد');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 4/4');
process.exit(0);
