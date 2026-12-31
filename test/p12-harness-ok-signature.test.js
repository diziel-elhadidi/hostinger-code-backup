'use strict';
// p12-harness-ok-signature.test.js — بند الشيت HARNESS-OK-SIGNATURE-DRIFT (P12)
// البند: توقيع _ujops.harness().ok اتقلب بين الكوميتات — التيست بيطبع ✓ من غير ما يفحص.
// التيست ده بيقيس التوقيع على الهارنس الحقيقي: لازم يقبل (cond, label) و(label, cond) الاتنين،
// والفحص الفاشل لازم يطلع ✗ — يعني ماينفعش يطبع ✓ على شرط false.
const path = require('node:path');
const H = require('./_ujops');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const h = H.harness();
const lines = [];
const realLog = console.log;
console.log = (...a) => lines.push(a.join(' '));
try {
  h.ok(true, 'أ) شرط صح بالترتيب القديم');
  h.ok('ب) شرط غلط بالترتيب القديم', false);
  h.ok(1 === 1, 'ج) شرط صح بالترتيب الجديد');
  h.ok('د) شرط غلط بالترتيب الجديد', 1 === 2);
} finally { console.log = realLog; }

const txt = lines.join('\n');
ok(/✓[^\n]*أ\)/.test(txt), '١) ok(cond, label) بينفع وبيطبع ✓', lines);
ok(/✗[^\n]*ب\)/.test(txt), '٢) ok(label, false) بيطبع ✗ (مش ✓ على شرط غلط)', lines);
ok(/✓[^\n]*ج\)/.test(txt), '٣) ok(cond, label) بالشكل التاني بينفع', lines);
ok(/✗[^\n]*د\)/.test(txt), '٤) الشرط الغلط مابيتحسبش نجاح في أي ترتيب', lines);
ok(lines.length === 4, '٥) أربع فحوص ⇒ أربع سطور بالظبط (مفيش سطر زيادة ولا ناقص)', lines.length);

console.log('\np12-harness-ok-signature: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
