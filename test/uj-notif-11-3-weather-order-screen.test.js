'use strict';
// UJ-NOTIF-11.3 — عرض تحذير الطقس في شاشة طلب العميل.
// المتوقع: شاشة الطلب في public/app.js فيها عنصر تحذير طقس بيظهر للعميل وهو بيطلب.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const m = app.match(/طقس|weather|أمطار/gi) || [];
ok(m.length > 0, 'شاشة/كود العميل فيه تحذير طقس', 'public/app.js: صفر ذكر لطقس/weather');
console.log((fail ? 'FAIL' : 'PASS') + ' uj-notif-11-3 ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
