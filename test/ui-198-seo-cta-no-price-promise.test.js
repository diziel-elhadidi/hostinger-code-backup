'use strict';
// test/ui-198-seo-cta-no-price-promise.test.js — UI-198
// العيب: pricesOn=false لكن زرار ونص الـCTA في صفحات الـSEO بيوعدوا بسعر استرشادي في ثواني.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf('const cta = (t) =>');
const j = i + 900;
const fn = i > 0 ? SRC.slice(i, j) : '';
ok(fn.length > 100, 'دالة الـCTA موجودة');
ok(/pricesOn\(\)/.test(fn), 'النص بيتحكم فيه pricesOn');
ok(/عرض سعر/.test(fn), 'في نسخة «عرض سعر» لما الأسعار مقفولة');
ok(/quote\.html/.test(fn), 'الزرار بيودّي على طلب عرض سعر');
console.log('\nui-198: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
