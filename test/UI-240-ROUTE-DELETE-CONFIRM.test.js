'use strict';
// UI-240 — حذف الخط ماياخدش أنواع العربيات كلها بضغطة واحدة (أمر محمد ١ يناير ٢٠٢٧)
//   node test/UI-240-ROUTE-DELETE-CONFIRM.test.js
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const m = SRC.match(/class: 'sq-x', title: 'حذف الخط بالكامل'[\s\S]{0,400}?\}/);
ok(!!m, '١) زرار حذف الخط موجود', null);
const blk = m ? m[0] : '';
ok(/askConfirm\(/.test(blk), '٢) بيطلب تأكيد قبل الحذف', blk.slice(0, 90));
ok(/g\.length/.test(blk), '٣) التأكيد بيقول عدد أنواع العربيات اللي هتتحذف', blk.slice(0, 140));
ok(/if \(!await askConfirm\([^)]*\)\) return;/.test(blk), '٤) لو المستخدم رفض مفيش حذف', blk.slice(0,120));
ok(/const types = g\.map/.test(blk), '٥) الحذف بيتم بعد التأكيد بس', null);
console.log('RESULT UI-240 pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
