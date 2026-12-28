'use strict';
// UJ-NOTIF-11.5 — تحذير الطقس في مركز الإشعارات.
// المتوقع: مركز الإشعارات بيعرض نوع «طقس» (type/kind = weather) زي باقي الأنواع.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const n = fs.readFileSync(path.join(ROOT, 'notify.js'), 'utf8');
ok(/weather|طقس/i.test(n), 'notify.js فيه نوع/تحذير طقس', 'notify.js: صفر ذكر لطقس/weather');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const center = /notif/i.test(app);
ok(center, 'مركز الإشعارات موجود في الشاشة');
ok(/weather|طقس/i.test(app), 'مركز الإشعارات بيعرض نوع الطقس', 'public/app.js: صفر ذكر لطقس/weather');
console.log((fail ? 'FAIL' : 'PASS') + ' uj-notif-11-5 ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
