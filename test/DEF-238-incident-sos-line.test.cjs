'use strict';
// ============================================================================
// test/DEF-238-incident-sos-line.test.cjs — DEF-238 (UJ-DISP-14-3)
//   البند (اللي يخص النظام): رقم الطوارئ ظاهر على شاشة الحادث + الواقعة بتتقفل بمسار مكتوب.
//   الإغلاق بالمسار المكتوب موجود في deficit.js. الفحص هنا لسطر الطوارئ على شاشة الواقعة.
//   node test/DEF-238-incident-sos-line.test.cjs
// ============================================================================
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');

ok('DEF-238: سطر الطوارئ موجود لشاشة الوقائع', /key === 'incidents'/.test(app) && /طوارئ:/.test(app));
ok('DEF-238: الرقم من الإعدادات (sos_phone / emergency_whatsapp)', /sos_phone/.test(app) && /emergency_whatsapp/.test(app));
ok('DEF-238: الرقم قابل للاتصال (tel:)', /href: 'tel:'/.test(app));
ok('DEF-238: مفيش رقم مكتوب في الكود (من الإعدادات بس)', !/tel:\s*'0\d{9,}'/.test(app));
ok('DEF-238: الإغلاق بمسار مكتوب — إغلاق الشكوى بمسار في deficit.js', /resolution/.test(fs.readFileSync(path.join(root, 'deficit.js'), 'utf8')));
console.log('DEF-238: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
