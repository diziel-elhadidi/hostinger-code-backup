'use strict';
// LOAD-PAY-GATE-DEFAULTS-WARN — الافتراضي في بوابة الدفع «block» مش «warn»: البوابة المالية تفشل مقفولة.
// من غير هارنس: بنقرا DEF_MODE من paygate نفسه، وبنشوف الوضع اللي بيرجعه من غير أي مفتاح في الإعدادات.
//   node test/load-pay-gate-defaults-warn-code.test.js
const path = require('node:path');
const fs = require('node:fs'); const os = require('node:os');
const DIR = path.join(os.tmpdir(), 'dz-test-lpg-' + process.pid);
fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;   // قاعدة معزولة معروفة للحارس (drill)
const PG = require(path.join(__dirname, '..', 'paygate'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ LOAD-PAY-GATE-DEFAULTS-WARN: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ LOAD-PAY-GATE-DEFAULTS-WARN: ' + l); } };

ok(PG.DEF_MODE === 'block', 'الافتراضي المعلن DEF_MODE = block', PG.DEF_MODE);
ok(PG.MODES.indexOf('block') >= 0 && PG.MODES.indexOf('warn') >= 0 && PG.MODES.indexOf('off') >= 0, 'الأوضاع التلاتة موجودة', PG.MODES);
ok(PG.mode() === 'block', 'mode() من غير مفتاح = block', PG.mode());
ok(PG.moveMode() === 'block', 'moveMode() من غير مفتاح = block', PG.moveMode());
// ومفيش وضع بيرجع warn افتراضيًا لو المفتاح مش موجود أو قيمته غريبة
ok(PG.mode() !== 'warn' && PG.moveMode() !== 'warn', 'مفيش رجوع صامت لـwarn', { m: PG.mode(), mm: PG.moveMode() });
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
