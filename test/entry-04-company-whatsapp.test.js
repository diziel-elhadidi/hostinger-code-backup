'use strict';
// ENTRY-04 — واتساب الشركة: مراجعة وتأكيد على الشاشة.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/واتساب الشركة/.test(app), 'زرار واتساب الشركة موجود في الشاشة', 'صفر ذكر');
ok(/coWa\(/.test(app), 'الرقم بييجي من إعداد واتساب الشركة (coWa)', 'مفيش coWa');
console.log((fail ? 'FAIL' : 'PASS') + ' entry-04 ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
