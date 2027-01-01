'use strict';
// UI-075 — النطاق الافتراضي في الحاسبة ١٥٪ وقابل للتغيير من الإعدادات (أمر main ١ يناير ٢٠٢٧)
//   قبل: spread: 0 ⇒ «من – إلى» مايظهرش في الحاسبة أصلاً.
//   node test/UI-075-SPREAD-DEFAULT.test.js
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('ui075');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const PR = require(path.join(ROOT, 'pricing.js'));

const cfg0 = PR.get ? PR.get() : PR.defaults();
const sp0 = cfg0 && cfg0.spread;
ok(sp0 === 0.15, '١) النطاق الافتراضي ١٥٪ (كان صفر)', sp0);
D.setSetting('reftariff_spread', 0.25); D.bump();
const cfg1 = PR.get ? PR.get() : PR.defaults();
ok(cfg1 && cfg1.spread === 0.25, '٢) الإعداد بيتحكم في الافتراضي (٠٫٢٥)', cfg1 && cfg1.spread);
D.setSetting('reftariff_spread', 0); D.bump();
const cfg2 = PR.get ? PR.get() : PR.defaults();
ok(cfg2 && cfg2.spread === 0, '٣) صفر مسموح لو حد ظبطه بنفسه', cfg2 && cfg2.spread);
const src = require('node:fs').readFileSync(path.join(ROOT, 'pricing.js'), 'utf8');
ok(/reftariff_spread/.test(src), '٤) المفتاح متقرأ من الإعدادات', null);
console.log('RESULT UI-075 pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
