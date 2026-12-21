'use strict';
// ============================================================================
// عطل: «جهاز جديد محتاج موافقة» ومفيش طلب في «أجهزتي» — الفرع لازم يسجّل صف pending
//   node test/device-request.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const DEV = fs.readFileSync(path.join(__dirname, '..', 'devices.js'), 'utf8');

ok(/function ownerGate/.test(DEV), 'ownerGate موجود');
const iNew = DEV.indexOf("return { action: 'login_owner_new_device'");
ok(iNew > 0, 'فرع الجهاز الجديد موجود');
const before = DEV.slice(0, iNew);
const seg = before.slice(before.lastIndexOf('const sameNet'));
ok(/INSERT INTO registered_devices/.test(seg), 'الفرع بيسجّل صف في registered_devices قبل الرد');
ok(/'pending'/.test(seg), 'الصف بيتسجل بحالة pending');
ok(/ON CONFLICT\(user_id,did\)/.test(seg), 'الكتابة آمنة لو الصف موجود (ON CONFLICT)');

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
