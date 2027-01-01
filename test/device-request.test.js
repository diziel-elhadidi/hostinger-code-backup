'use strict';
// ============================================================================
// 2026-12-21 (قرار محمد عبر main): مفيش باب موافقة. الجهاز الجديد بيتسجل «معتمد»
// من أول دخول، والملك بيوصله إشعار (معلومة مش تصريح).
//   node test/device-request.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const DEV = fs.readFileSync(path.join(__dirname, '..', 'devices.js'), 'utf8');

ok(/function ownerGate/.test(DEV), 'ownerGate موجود');
const iNew = DEV.indexOf("return { action: 'owner_device_new_login'");
ok(iNew > 0, 'فرع الجهاز الجديد موجود');
const before = DEV.slice(0, iNew);
const seg = before.slice(before.lastIndexOf('const sameNet'));
ok(/INSERT INTO registered_devices/.test(seg), 'الفرع بيسجّل صف في registered_devices قبل الرد');
ok(/'approved'/.test(seg), 'الصف بيتسجل بحالة approved (مفيش انتظار موافقة)');
ok(/ON CONFLICT\(user_id,did\)/.test(seg), 'الكتابة آمنة لو الصف موجود (ON CONFLICT)');
ok(/notify/.test(DEV) && !/return \{ action: 'login_owner_new_device'/.test(DEV), 'الإشعار موجود ومفيش رد «بانتظار الموافقة»');

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
