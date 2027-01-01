'use strict';
// DEC-MIN-TRIP-PRICE-8000 — الحد الأدنى لسعر النقلة ٨٬٠٠٠ (قرار محمد ١٧ ديسمبر) وقابل للتغيير من الإعدادات
//   node test/DEC-MIN-TRIP-PRICE-8000.test.js
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('mintrip');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const PR = require(path.join(ROOT, 'pricing.js'));

const cfg0 = PR.get ? PR.get() : PR.defaults();
ok(cfg0 && cfg0.min_price === 8000, '١) الحد الأدنى الافتراضي ٨٬٠٠٠', cfg0 && cfg0.min_price);
D.setSetting('min_trip_price', 9500); D.bump();
const cfg1 = PR.get ? PR.get() : PR.defaults();
ok(cfg1 && cfg1.min_price === 9500, '٢) الإعداد بيتحكم في الحد (٩٬٥٠٠)', cfg1 && cfg1.min_price);
D.setSetting('min_trip_price', 8000); D.bump();
const src = require('node:fs').readFileSync(path.join(ROOT, 'pricing.js'), 'utf8');
ok(/min_trip_price/.test(src), '٣) المفتاح متقرأ من الإعدادات', null);
ok(/cfg\.min_price > 0 && price < cfg\.min_price/.test(src), '٤) الحد بيتطبق على السعر في التسعير', null);
console.log('RESULT DEC-MIN-TRIP-PRICE pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
