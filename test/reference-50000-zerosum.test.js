'use strict';
// ============================================================================
// REFERENCE-50000-ZEROSUM — المثال المرجعي اللي محمد أكد عليه «تم».
//   مصدر القرار: محمد ٢٨ ديسمبر (عبر main، ٩:٢٧م): نقلة أجرها ٥٠٬٠٠٠ (مفيش سعر مورد مسجل):
//   العميل ٥١٬٥٠٠ + ضريبة ١٤٪ ٧٬٢١٠ = ٥٨٬٧١٠ · العربية ٤٠٬٠٠٠ · تأمين ٦٬٥٠٠ · وكيل ١٬٠٠٠ ·
//   عمولة ديزل صافي ٢٬٥٠٠ + إداري ١٬٥٠٠ = ديزل إجمالي ٤٬٠٠٠ · ضريبة ٧٬٢١٠ — المجموع ٥٨٬٧١٠.
//   node test/reference-50000-zerosum.test.js
// ============================================================================
const H = require('./_evharness').boot('ref50000');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'REFERENCE-50000-ZEROSUM: ' + l, x);
const D = H.D, ins = H.ins;
ins('parties', { code: 'CL-R50', type: 'عميل مباشر', name: 'عميل المرجع', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
ins('offers', { code: 'OF-R50', date: '2026-12-20', client: 'CL-R50', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', tons: 20, trucks_needed: 1, price: 50000, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', is_test: 0 });
ins('operations', { code: 'OP-R50', offer: 'OF-R50', status: 'منفذة', start_date: '2026-12-21', tons: 20, c_rate: 50000, c_cur: 'جنيه', s_cur: 'جنيه' });
D.bump();
const R = require('../compute').computeAll();
const o = (R.R.operations || []).find((x) => x.code === 'OP-R50') || {};
const c = (o.cp_components || []).reduce((a, x) => (a[x.key] = x.value, a), {});
const SP = require('../pricelayer').splitPrice(50000, 'single', null, 0);

// ١) صف الفاتورة
H.ok(Number(o.client_price) === 51500 || Number(SP.invoice) === 51500, 'العميل قبل الضريبة = ٥١٬٥٠٠ (٥٠٬٠٠٠ + إداري ١٬٥٠٠)', { cp: o.client_price, inv: SP.invoice });
H.ok(Number(c.admin) === 1500, 'الإداري = ١٬٥٠٠ (٣٪ × ٥٠٬٠٠٠)', c.admin);
H.ok(Number(c.vat) === 7210, 'الضريبة = ٧٬٢١٠ (١٤٪ × ٥١٬٥٠٠)', c.vat);

// ٢) التوزيع
H.ok(Number(SP.cost_budget) === 40000, 'العربية = ٤٠٬٠٠٠', SP.cost_budget);
H.ok(Number(SP.insurance_reserved) === 6500, 'التأمين = ٦٬٥٠٠', SP.insurance_reserved);
H.ok(Number(SP.agent) === 1000, 'الوكيل = ١٬٠٠٠', SP.agent);
// تصحيح main ٩:٢٩م: «ديزل صافي ٢٬٥٠٠» و«الإداري ١٬٥٠٠» سطرين من نفس الـ٤٬٠٠٠ —
// الكود بيطلّع الإجمالي (٤٬٠٠٠)، وصافي العمولة = ٤٬٠٠٠ − الإداري ١٬٥٠٠ = ٢٬٥٠٠.
H.ok(Number(SP.dizel_take) === 4000, 'ديزل الإجمالي = ٤٬٠٠٠', SP.dizel_take);
H.ok(Number(SP.dizel_take) - Number(c.admin) === 2500, 'عمولة ديزل الصافي = ٢٬٥٠٠ (٤٬٠٠٠ − إداري ١٬٥٠٠)', Number(SP.dizel_take) - Number(c.admin));

// ٣) القفل: الستة = ٥٨٬٧١٠
const sum = Number(SP.cost_budget) + Number(SP.insurance_reserved) + Number(SP.agent) + Number(SP.dizel_take) + Number(c.vat);
H.ok(sum === 58710, 'المجموع = ٥٨٬٧١٠ (٤٠٬٠٠٠ + ٦٬٥٠٠ + ١٬٠٠٠ + ٤٬٠٠٠ + ٧٬٢١٠)', { sum: sum, parts: { truck: SP.cost_budget, ins: SP.insurance_reserved, agent: SP.agent, dizel: SP.dizel_take, vat: c.vat } });

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
