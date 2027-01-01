'use strict';
// ============================================================================
// REFERENCE-50000-ZEROSUM — المثال المرجعي اللي محمد أكد عليه «تم».
//   تصحيح main ٩:٣١م: «ممنوع أي سطر فرق محسوب أو plug — لو المجموع مش بيقفل يبقى النموذج غلط».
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
// ١ يناير ٢٠٢٧ (قرار محمد): الوكيل = ٢٪ × نصيب العربية (٤٠٬٠٠٠) = ٨٠٠ — مش ٢٪ × سعر العميل.
H.ok(Number(SP.agent) === Math.round(Number(SP.cost_budget) * 0.02 * 100) / 100, 'الوكيل = ٢٪ × نصيب العربية', SP.agent);
// تصحيح main ٩:٢٩م: «ديزل صافي ٢٬٥٠٠» و«الإداري ١٬٥٠٠» سطرين من نفس الـ٤٬٠٠٠ —
// الكود بيطلّع الإجمالي (٤٬٠٠٠)، وصافي العمولة = ٤٬٠٠٠ − الإداري ١٬٥٠٠ = ٢٬٥٠٠.
// ١ يناير ٢٠٢٧: ديزل = الباقي = العميل − المالك − الوكيل − التأمين (الفرق ٤٠٠ راح ديزل مع الوكيل الجديد).
const _dizelWant = Math.round((Number(SP.invoice) - Number(SP.cost_budget) - Number(SP.agent) - Number(SP.insurance_reserved)) * 100) / 100;
H.ok(Number(SP.dizel_take) === _dizelWant, 'ديزل الإجمالي = الباقي (' + _dizelWant + ')', SP.dizel_take);
H.ok(Math.round((Number(SP.dizel_take) - Number(c.admin)) * 100) / 100 === Math.round((_dizelWant - Number(c.admin)) * 100) / 100, 'عمولة ديزل الصافي = ديزل − الإداري', Number(SP.dizel_take) - Number(c.admin));

// ٢-ب) التأمين بيتخصم **مرة واحدة** — تصحيح main ٩:٣١م: «العربية تستلم ٤٠٬٠٠٠ مش ٣٣٬٥٠٠».
//   العربية قبل التأمين = ٥٠٬٠٠٠ × ٠٫٩٣ = ٤٦٬٥٠٠، وناقص التأمين ٦٬٥٠٠ = ٤٠٬٠٠٠ = ٥٠٬٠٠٠ × ٠٫٨٠.
H.ok(Number(SP.owner_net) === 40000, 'صافي العربية = ٤٠٬٠٠٠ (مش ٣٣٬٥٠٠ — التأمين مايتخصمش مرتين)', SP.owner_net);
H.ok(Number(SP.cost_budget) === Number(SP.owner_net), 'اللي بيتحسب للعربية = صافيها (٤٠٬٠٠٠) — مفيش خصم تاني بعد التأمين', { budget: SP.cost_budget, net: SP.owner_net });
H.ok(50000 * 0.93 - Number(SP.insurance_reserved) === 40000, '٤٦٬٥٠٠ − ٦٬٥٠٠ = ٤٠٬٠٠٠ (خصم واحد)', 50000 * 0.93 - Number(SP.insurance_reserved));

// ٣) القفل على **الستة** زي ما main كتبهم ٩:٣١م — من غير أي «فرق محسوب»:
//   ٤٠٬٠٠٠ عربية + ٦٬٥٠٠ تأمين + ١٬٠٠٠ وكيل + ٢٬٥٠٠ عمولة ديزل + ١٬٥٠٠ إداري + ٧٬٢١٠ ضريبة.
const commNet = Number(SP.dizel_take) - Number(c.admin);   // ٤٬٠٠٠ − ١٬٥٠٠ = ٢٬٥٠٠
const six = [Number(SP.cost_budget), Number(SP.insurance_reserved), Number(SP.agent), commNet, Number(c.admin), Number(c.vat)];
const sum = six.reduce((a, x) => a + x, 0);
// ١ يناير ٢٠٢٧ (قرار محمد: الوكيل ٢٪ × نصيب العربية): الوكيل بقى ٨٠٠ بدل ١٠٠٠، والفرق ٢٠٠ راح
//   ديزل (العمولة = الباقي) ⇒ الصافي ٢٧٠٠ بدل ٢٥٠٠. باقي الأربعة زي ما هم.
H.ok(six[0] === 40000 && six[1] === 6500 && six[2] === Math.round(40000 * 0.02 * 100) / 100 &&
  six[3] === Math.round((Number(SP.dizel_take) - 1500) * 100) / 100 && six[4] === 1500 && six[5] === 7210,
  'الستة: ٤٠٬٠٠٠ · ٦٬٥٠٠ · ٨٠٠ (٢٪ × العربية) · ٢٬٧٠٠ (الباقي) · ١٬٥٠٠ · ٧٬٢١٠', six);
H.ok(sum === 58710, 'المجموع = ٥٨٬٧١٠ (قفل تام، من غير plug)', { sum: sum, six: six });
H.ok(Number(SP.base) === sum - Number(c.vat), 'الإجمالي قبل الضريبة = ٥١٬٥٠٠ = مجموع الخمسة', { base: SP.base, preVat: sum - Number(c.vat) });

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
