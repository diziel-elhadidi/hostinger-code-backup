'use strict';
// UI-323 — تقدير سريع للزائر على الرئيسية: نسخة مبسّطة بدون أي سعر داخلي (أمر main ١ يناير ٢٠٢٧)
//   node test/UI-323-QUICK-ESTIMATE.test.js
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const QE = fs.readFileSync(path.join(ROOT, 'public', 'quick-estimate.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const CALC = fs.readFileSync(path.join(ROOT, 'public', 'pricing-calc.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
ok(/quick-estimate\.js/.test(IDX), '١) السكربت متحمّل في الرئيسية', null);
ok(/id="qe-from"|qe-from/.test(QE) && /qe-to/.test(QE), '٢) خانتين: من وإلى', null);
ok(/\/calculator/.test(QE), '٣) بيودّي لصفحة الحاسبة', null);
ok(!/\d{3,}\s*(ج|جنيه|EGP)/.test(QE), '٤) مفيش أي سعر مكتوب في ملف الرئيسية', null);
ok(!/price|min_price|profit|margin/i.test(QE), '٥) مفيش أي بيانات تسعير داخلية في الملف', null);
ok(/URLSearchParams/.test(CALC) && /q-from/.test(CALC) && /q-to/.test(CALC), '٦) الحاسبة بتقرا المعاملات وتكمّل الخانات', null);
ok(/landing-widget|__dzqeLoaded/.test(QE), '٧) بيشتغل على الرئيسية بس', null);
console.log('RESULT UI-323-QUICK-ESTIMATE pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
