'use strict';
// ============================================================================
// STATUS-KEY-WITHDRAWN (١ يناير ٢٠٢٧)
// «انسحب المالك» كانت بتتقارن كنص في ٤ مواضع في شاشة عروض المورد:
//   زرار «بلّغ العميل واتساب» (قرار) · تاريخ السحب · كلاس الصف · نص الخلية.
// الحكم: البايلود بيبعت status_key من statuskeys، والشاشة بتحكم بالمفتاح.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = path.join(__dirname, '..');
const SK = require('../statuskeys');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- ١) المفتاح ----------
ok(SK.keyOf('انسحب المالك') === 'withdrawn', '١) «انسحب المالك» ⇒ مفتاح withdrawn', SK.keyOf('انسحب المالك'));
ok(SK.keyOf('سحب المالك') === 'withdrawn', '٢) الصيغة التانية ⇒ نفس المفتاح');
ok(SK.isWithdrawn('انسحب المالك') === true && SK.isWithdrawn('تم الرد') === false, '٣) isWithdrawn بيفرّق');

// ---------- ٢) البايلود ----------
const qs = fs.readFileSync(path.join(R, 'quotes.js'), 'utf8');
const shape = (qs.match(/Object\.assign\(r, \{[^\n]*status_key[^\n]*/) || [])[0] || '';
ok(/status_key/.test(shape), '٤) صف العرض في quotes.js بيحمل status_key', shape.slice(0, 120));
ok(/statuskeys'\)\.keyOf\(q\.status\)/.test(shape), '٥) والمفتاح جاي من statuskeys مش من نص مكتوب');

// ---------- ٣) الشاشة ----------
const app = fs.readFileSync(path.join(R, 'public/app.js'), 'utf8');
ok(!/q\.status === 'انسحب المالك'/.test(app), '٦) مفيش مقارنة نص على «انسحب المالك» في app.js');
ok((app.match(/qIsWithdrawn\(/g) || []).length >= 4, '٧) الأربع مواضع بقت على المفتاح', (app.match(/qIsWithdrawn\(/g) || []).length);
const helperSrc = (app.match(/const qIsWithdrawn = \(q\) => [^\n]+/) || [])[0] || '';
ok(!!helperSrc, '٨) الدالة موجودة');
const isWd = new Function('return ' + helperSrc.replace(/^const qIsWithdrawn = /, '').replace(/;$/, ''))();

// ---------- ٤) السلوك ----------
ok(isWd({ status: 'أي حاجة', status_key: 'withdrawn' }) === true, '٩) الصف بالمفتاح ⇒ منسحب (حتى لو النص اتغيّر)');
ok(isWd({ status: 'انسحب المالك', status_key: 'priced' }) === false, '١٠) المفتاح بيكسب على النص — مفيش حكمين');
ok(isWd({ status: 'انسحب المالك' }) === true, '١١) صف قديم بلا مفتاح (كاش) ⇒ قراءة النص في المكان الواحد ده');
ok(isWd({ status: 'تم الرد' }) === false, '١٢) صف عادي ⇒ مش منسحب');
ok(isWd(null) === false && isWd({}) === false, '١٣) صف فاضي ⇒ مش منسحب (مش استثناء)');

console.log('\nSTATUS-KEY-WITHDRAWN: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
