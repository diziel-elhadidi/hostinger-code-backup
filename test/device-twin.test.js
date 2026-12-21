'use strict';
// ============================================================================
// التطبيق مايبعتش device-id → كل محاولة جهاز جديد. القاعدة: نفس IP + نفس UA = نفس الجهاز
//   node test/device-twin.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const DEV = fs.readFileSync(path.join(__dirname, '..', 'devices.js'), 'utf8');
ok(/status='approved' AND COALESCE\(ip/.test(DEV), 'فيه مطابقة توأم على المعتمد (IP + الاسم)');
ok(/login_owner_device_twin_approved/.test(DEV), 'التوأم المعتمد بيرجّع سماح مسجّل');
ok(/SET last_seen=\?, attempts=COALESCE\(attempts,0\)\+1/.test(DEV), 'آخر ظهور وعدد المحاولات بيتحدثوا');
const iTwin = DEV.indexOf("const twinOk");
ok(iTwin > 0, 'مطابقة التوأم المعتمد موجودة');
ok(!/INSERT INTO registered_devices[\s\S]{0,220}'pending'/.test(DEV), 'مفيش صفوف معلّقة — الجهاز بيتسجل معتمد من أول دخول');
ok(/INSERT INTO registered_devices[\s\S]{0,220}'approved'/.test(DEV), 'الجهاز الجديد بيتسجل معتمد من أول دخول (مفيش باب موافقة)');
console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
