'use strict';
// test/uj-price-comm-1-sharp.test.js — UJ-PRICE-COMM-1 (قسم ١ العميل) · قرار ٢٢ ديسمبر
//   حارس أساس العمولة: العمولة = نسبة من **نولون العميل** (الوزن × سعر العميل)، والمبلغ المكتوب
//   على النقلة بيتغلب. السبب الموثّق: لو النولون جاي من عرض مورد قبله العميل، هامش ديزل داخل السعر
//   أصلًا — فحساب العمولة على سعر المورد تاني = عمولة مرتين.
//   node test/uj-price-comm-1-sharp.test.js
const fs = require('node:fs'); const path = require('node:path');
const CMP = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const i = CMP.indexOf('o.commission_amt = !hasC ? null');
ok(i > 0, 'UJ-PRICE-COMM-1: حساب العمولة موجود في compute.js', String(i));
const line = i > 0 ? CMP.slice(i, CMP.indexOf('\n', i)) : '';
ok(/mul\(nolonC, o\.commission_pct\)/.test(line), 'UJ-PRICE-COMM-1: العمولة نسبة من نولون العميل (nolonC) مش من سعر المورد', line.slice(0, 160));
ok(/N\(o\.commission\)/.test(line), 'UJ-PRICE-COMM-1: المبلغ المكتوب على النقلة بيتغلب على النسبة', line.slice(0, 160));

const nolon = CMP.indexOf('const nolonC = mul(qty, o.c_rate)');
ok(nolon > 0, 'UJ-PRICE-COMM-1: نولون العميل = الكمية × سعر العميل', String(nolon));

ok(/UJ-PRICE-COMM-1/.test(CMP), 'UJ-PRICE-COMM-1: القرار موثّق في الكود نفسه (سبب الأساس)', 'مش موثّق');
ok(/هامج ديزل أصلًا|هامش ديزل/.test(CMP), 'UJ-PRICE-COMM-1: السبب مكتوب (الهامش داخل سعر المورد — العمولة مرتين لو اتحسبت عليه)', 'مش مكتوب');

// العمولة مش بتتحسب من سعر المورد
const badBasis = /mul\(mul\(qty, o\.s_rate\), o\.commission_pct\)/.test(CMP);
ok(!badBasis, 'UJ-PRICE-COMM-1: مفيش أي حساب عمولة على سعر المورد', String(badBasis));

console.log('\nuj-price-comm-1: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
