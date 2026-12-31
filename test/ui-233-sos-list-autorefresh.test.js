'use strict';
// test/ui-233-sos-list-autorefresh.test.js — UI-233
// العيب: قايمة الاستغاثات (#/sos) مابتتحدّثش لوحدها — اللي فاتحها مش بيشوف استغاثة جديدة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf('async function pageSosList(main) {');
const j = SRC.indexOf('async function pageSos(', i);
const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(fn.length > 200, 'قايمة الاستغاثات موجودة');
ok(/setInterval\(/.test(fn), 'فيها مؤقت تحديث');
ok(/20000/.test(fn), 'التحديث كل ٢٠ ثانية');
ok(/document\.hidden/.test(fn), 'مابيحدثش وهي في الخلفية');
ok(/clearInterval/.test(fn), 'المؤقت بيتوقف لما الشاشة تتقفل');
console.log('\nui-233: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
