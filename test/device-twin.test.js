'use strict';
// ============================================================================
// التطبيق مايبعتش device-id → كل محاولة جهاز جديد. القاعدة: نفس IP + نفس UA = نفس الجهاز
//   node test/device-twin.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const DEV = fs.readFileSync(path.join(__dirname, '..', 'devices.js'), 'utf8');
ok(/status='approved' AND COALESCE\(ip,'\''\)=\? AND COALESCE\(label,'\''\)=\?/.test(DEV), 'فيه مطابقة توأم على المعتمد (IP + الاسم)');
ok(/login_owner_device_twin_approved/.test(DEV), 'التوأم المعتمد بيرجّع سماح مسجّل');
ok(/SET last_seen=\?, attempts=COALESCE\(attempts,0\)\+1/.test(DEV), 'آخر ظهور وعدد المحاولات بيتحدثوا');
const iTwin = DEV.indexOf("const twinOk");
const iPend = DEV.indexOf("const twin =");
ok(iTwin > 0 && iPend > iTwin, 'المعتمد بيتفحص قبل المعلّق');
ok(/INSERT INTO registered_devices[\s\S]{0,200}'pending'/.test(DEV), 'الصف المعلّق بيتسجل');
console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
