'use strict';
// ============================================================================
// ADMIN-BASE-SPLIT-VS-INVOICE — الإداري وعاء واحد: **أجر النقل بس** في الفاتورة وفي التقسيم.
//   مصدر القرار: محمد ٢٨ ديسمبر ٩:٢٤م («إداري ٣٪ على أجر النقل بس، مش على المصاريف») — عبر main ١٠:٢٠م:
//   «(أ) الإداري على النولون بس في المحركين · clientprice.js:226 هو الصح وpricelayer هو اللي بيخالف».
//   العيب اللي كان: pricelayer بيحسب ٣٪ على السعر كله ⇒ على ٦٠٬٠٠٠ نولون + ١٬٥٠٠ إضافات كان الإداري
//   ١٬٨٤٥ في التقسيم و١٬٨٠٠ في الفاتورة — فرق ٤٥ = ٣٪ × الإضافات.
//   node test/admin-base-split-vs-invoice-1228.test.js
// ============================================================================
const H = require('./_evharness').boot('admbase');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'ADMIN-BASE-SPLIT-VS-INVOICE: ' + l, x);
const D = H.D, ins = H.ins;
const PL = require('../pricelayer');
const TS = require('../tripsplit');
const r2 = (x) => Math.round((+x) * 100) / 100;

ins('parties', { code: 'CL-AB', type: 'عميل مباشر', name: 'عميل الوعاء', status: 'نشط', approval: 'معتمد', credit_limit: 500000, is_test: 0 });
ins('offers', { code: 'OF-AB', date: '2026-12-20', client: 'CL-AB', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', tons: 30, trucks_needed: 1, price: 61500, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', pay_terms: 'كاش', is_test: 0 });
// نقلة: نولون ٦٠٬٠٠٠ + إضافات ١٬٥٠٠ (طريق ٥٠٠ + بياتات ١٬٠٠٠) + قسط مكتوب ١٬٥٠٠
ins('operations', { code: 'OP-AB', offer: 'OF-AB', status: 'منفذة', start_date: '2026-12-21', tons: 30, c_rate: 60000, s_rate: 48000, c_cur: 'جنيه', s_cur: 'جنيه', c_road: 500, c_overnight: 1000, ins_price: 1500, is_test: 0 });
D.bump();

const K = require('../compute');
const R = K.computeAll();
const op = (R.R.operations || []).find((x) => x.code === 'OP-AB') || {};
const cpAdmin = r2(op.cp_admin || 0);
const clientPrice = r2(op.client_price || 0);

// ١) الفاتورة: الإداري على النولون بس
H.ok(cpAdmin === 1800, 'الفاتورة: الإداري = ٣٪ × ٦٠٬٠٠٠ نولون = ١٬٨٠٠ (مش ١٬٨٤٥)', cpAdmin);
// سعر الاتفاق ٦١٬٥٠٠ (٦٠٬٠٠٠ نولون + ١٬٥٠٠ إضافات) والإداري ١٬٨٠٠ فوقه ⇒ اللي قبل الضريبة ٦٣٬٣٠٠
const beforeVat = r2(clientPrice + cpAdmin);
H.ok(clientPrice === 61500 && beforeVat === 63300, 'سعر الاتفاق ٦١٬٥٠٠ + إداري ١٬٨٠٠ = ٦٣٬٣٠٠ قبل الضريبة', { price: clientPrice, beforeVat: beforeVat });

// ٢) التقسيم على نفس النقلة: نفس الإداري بالقرش
const sp = TS.splitOf(op);
H.ok(sp && sp.ok !== false, 'التقسيم اتحسب', sp && (sp.code || 'ok'));
H.ok(r2(sp.admin) === cpAdmin, 'التقسيم بيدي نفس الإداري بالقرش (١٬٨٠٠)', { split: r2(sp.admin), invoice: cpAdmin });
H.ok(r2(sp.invoice) === beforeVat, 'ونفس اللي العميل بيدفعه قبل الضريبة (٦٣٬٣٠٠)', JSON.stringify({ split: r2(sp.invoice), invoice: beforeVat }));

// ٣) الصفر-سوم على الرقم الصح
const zero = r2(r2(sp.cost_budget) + r2(sp.insurance_reserved) + r2(sp.dizel_take) + r2(sp.agent));
H.ok(zero === beforeVat, 'صفر-سوم: العربية + التأمين + ديزل + الوكيل = ٦٣٬٣٠٠', JSON.stringify({ zero: zero, invoice: beforeVat }));

// ٤) الفرق القديم (٤٥) اتصفّر: لو الإداري اتحسب على السعر كله كان هيبقى ١٬٨٤٥
H.ok(r2(61500 * 0.03) === 1845 && cpAdmin === 1800, 'الفرق ٤٥ = ٣٪ × ١٬٥٠٠ إضافات — اتصفّر في المحركين', { on_total: r2(61500 * 0.03), on_freight: cpAdmin });

// ٥) من غير إضافات: الإداري زي ما هو (مافيش تغيير سلوك)
const s0 = PL.splitPrice(50000, 'single', 40000, 0);
H.ok(r2(s0.admin) === 1500 && r2(s0.invoice) === 51500, 'نقلة بلا إضافات: الإداري ١٬٥٠٠ والعميل ٥١٬٥٠٠ (زي قبل)', { admin: r2(s0.admin), invoice: r2(s0.invoice) });

// ٦) لو النداء مرر adminBase صريح: الإداري بيتحسب عليه
const s1 = PL.splitPrice(61500, 'single', 48000, 1500, null, { adminBase: 60000 });
H.ok(r2(s1.admin) === 1800 && r2(s1.invoice) === 63300, 'adminBase صريح ٦٠٬٠٠٠ ⇒ إداري ١٬٨٠٠ والعميل ٦٣٬٣٠٠', { admin: r2(s1.admin), invoice: r2(s1.invoice) });

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
