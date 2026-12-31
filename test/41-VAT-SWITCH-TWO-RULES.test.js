'use strict';
// VAT-SWITCH-TWO-RULES (٣٠/١٢/٢٠٢٦، قرار محمد 313406681): قاعدة واحدة للضريبة.
//   قبل: compute بيحسب على «نعم» صريحة بس، والبوليصة (vatguard) بتعتبر الفاضي = الافتراضي العام ⇒ تعارض ⇒ ٠ ج.م في الحساب ورفض في البوابة.
//   بعد: الفاضي = يتبع الافتراضي العام، و«لا» صريحة = بدون ضريبة. الاتنين من نفس المصدر (vatguard).
const DIR = require('./_drill').mk('vattworules-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('vattworules');
const K = require('../compute');
const V = require('../vatguard');
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
try {
  const S = H.D.getSettings();
  const src = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
  ok(/vatguard'\)\.vatApplies/.test(src), '١) compute بيقرا من vatguard.vatApplies — مصدر واحد');
  ok(!/o\._vat = hasC && o\.c_vat === 'نعم'/.test(src), '٢) القاعدة القديمة (نعم صريحة بس) اتشالت من compute');
  ok(V.vatApplies({ c_vat: 'لا' }, S) === false, '٣) «لا» صريحة = بدون ضريبة دايمًا');
  ok(V.vatApplies({ c_vat: 'نعم' }, S) === true, '٤) «نعم» صريحة = ضريبة دايمًا');
  const globalOn = V.vatOn(S);
  ok(V.vatApplies({ c_vat: '' }, S) === globalOn, '٥) الفاضي = الافتراضي العام بالظبط (مش صفر ثابت)', { globalOn });
  ok(typeof K.computeAll === 'function', '٦) compute بيتحمّل وبيرجع خريطة النقلات');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
