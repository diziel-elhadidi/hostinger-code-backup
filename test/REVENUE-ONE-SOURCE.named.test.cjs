'use strict';
// test/REVENUE-ONE-SOURCE.named.test.cjs — مصدر واحد لإيراد النقلة
//   العيب: kpi.js كان بياخد agreed_price الأول، وcapacity.js بياخد client_price الأول ⇒ رقمين لنفس الشهر.
//   الصح: المبلغ اللي بيتحصّل = compute.clientTotal (نفس اللي الفوترة والتحصيل بيستخدموه).
const fs = require('fs'), path = require('path');
const RS = require('../revsource');
const C = require('../compute');
const R = require('./_stubdb').runner();

// ١) agreed_price مابيسابقش سعر العميل
const t1 = { code: 'T1', status: 'تم التسليم', client_price: 1200, agreed_price: 1000, calc: 'qty', qty_plan: 1, c_rate: 0 };
R.ok(RS.of(t1) === 1200, 'REVENUE-ONE-SOURCE · agreed_price=1000 وclient_price=1200 ⇒ الإيراد ١٢٠٠ (المبلغ المفوتر)', RS.of(t1));

// ٢) نفس مخرج compute.clientTotal بالحرف
const t2 = { code: 'T2', status: 'تم التسليم', client_price: 875.5, agreed_price: null };
R.ok(RS.of(t2) === C.clientTotal(t2), 'REVENUE-ONE-SOURCE · revsource.of = compute.clientTotal (نفس الدالة)', { a: RS.of(t2), b: C.clientTotal(t2) });

// ٣) من غير سعر مخزّن ⇒ بيتحسب من السعر × الكمية
const t3 = { code: 'T3', status: 'تم التسليم', client_price: null, agreed_price: null, calc: 'qty', qty_plan: 10, c_rate: 50 };
R.ok(RS.of(t3) === 500, 'REVENUE-ONE-SOURCE · مفيش سعر مخزّن ⇒ ١٠ × ٥٠ = ٥٠٠', RS.of(t3));

// ٤) مفيش أي سعر ⇒ صفر مش NaN
R.ok(RS.of({ code: 'T4', status: 'تم التسليم' }) === 0, 'REVENUE-ONE-SOURCE · مفيش أي سعر ⇒ ٠ (مش NaN)');

// ٥) النطاقات: المسلّمة بالفواتير على تاريخ التسليم · كل غير الملغاة على تاريخ البدء
const ops = [
  { code: 'A', status: 'تم التسليم', client_price: 100, delivery_date: '2026-12-15', start_date: '2026-12-14' },
  { code: 'B', status: 'جاري التنفيذ', client_price: 200, start_date: '2026-12-20' },
  { code: 'C', status: 'تم التسليم', client_price: 300, delivery_date: '2027-01-03', start_date: '2026-12-28' },
];
const dl = RS.sum(ops, 'delivered', '2026-12-01', '2026-12-31');
const ac = RS.sum(ops, 'active', '2026-12-01', '2026-12-31');
R.ok(dl.revenue === 100 && dl.ops === 1, 'REVENUE-ONE-SOURCE · نطاق «المسلّمة» = ١٠٠ (نقلة واحدة، بالفواتير على التسليم)', dl);
R.ok(ac.revenue === 600 && ac.ops === 3, 'REVENUE-ONE-SOURCE · نطاق «كل غير الملغاة» = ٦٠٠ (تلاتة، على البدء)', ac);

// ٦) حارس المصدر: مفيش معادلة إيراد تانية في الملفين
const kpi = fs.readFileSync(path.join(__dirname, '..', 'kpi.js'), 'utf8');
const cap = fs.readFileSync(path.join(__dirname, '..', 'capacity.js'), 'utf8');
R.ok(!/N\(o\.agreed_price\)\s*\|\|/.test(kpi), 'REVENUE-ONE-SOURCE · kpi.js مابيبدأش بـagreed_price');
R.ok(!/N\(o\.client_price\)\s*\|\|\s*N\(o\.agreed_price\)/.test(cap), 'REVENUE-ONE-SOURCE · capacity.js مابيعملش معادلة إيراد بنفسه');
R.ok(/require\('\.\/revsource'\)\.of/.test(kpi) && /require\('\.\/revsource'\)\.of/.test(cap), 'REVENUE-ONE-SOURCE · الاتنين بينادوا revsource.of');

R.done('REVENUE-ONE-SOURCE');
