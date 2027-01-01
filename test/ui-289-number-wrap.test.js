'use strict';
// ============================================================================
// test/ui-289-number-wrap.test.js — UI-289-NUMBER-WRAP (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   العيب: كشف الحساب — الأرقام الطويلة بتتقطع سطرين («45,935.94» و«GP» تحت).
//   السبب: قاعدة .tbl td.num كانت بتسمح بالكسر في أي مكان (white-space:normal + overflow-wrap:anywhere).
//   الفحص: خلية الرقم مش بتتكسر في أي ملف ستايل بيخدم الشاشة، وملفات الستايل متزامنة.
//   node test/ui-289-number-wrap.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const files = ['style.css', 'style-old.css'].map((f) => ({ f, s: fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8') }));

for (const { f, s } of files) {
  ok(/\.tbl td\.num,\.tblin td\.num\{white-space:nowrap;overflow-wrap:normal\}/.test(s), f + ': خلية الرقم ما بتتكسرش (nowrap)', '');
  ok(!/\.tbl td\.num,\.tblin td\.num\{white-space:normal/.test(s), f + ': قاعدة الكسر القديمة اتشالت');
  ok(/UI-289-NUMBER-WRAP/.test(s), f + ': البند مكتوب في الستايل عشان مايرجعش بالغلط');
}
// خلايا المبالغ في الشاشة بتستخدم كلاس num (نفس الخلية اللي اتصلحت)
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/class: 'num'/.test(app), 'خلايا الأرقام في الجداول بتستخدم كلاس num (نفس القاعدة)');
console.log('\nUI-289-NUMBER-WRAP: ' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
