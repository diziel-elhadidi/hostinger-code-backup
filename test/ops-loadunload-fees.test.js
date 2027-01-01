'use strict';
// ============================================================================
// test/ops-loadunload-fees.test.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282143390): مصاريف تحميل · مصاريف تفريغ · عطلة تحميل · عطلة تفريغ
//   node test/ops-loadunload-fees.test.js
// ٢٨ ديسمبر (قرار 282180975): القياس على **الدالة الواحدة** clientprice بدل opsfees — نفس التغطية بالحرف.
// بيثبت:
//   ١) الأربعة بيتحسبوا مستقلين (كل مبلغ لوحده)
//   ٢) المتحمّل بيحدد: العميل ⇒ داخل سعر العميل · الشركة/المورد ⇒ بره · الفاضي ⇒ بره + تحذير
//   ٣) النقلة القديمة (c_overnight) بتتقرا زي ما هي بالحرف
//   ٤) مفردات المتحمّل: العميل · الشركة · المورد (والمفردات القديمة المالك/ديزل مقبولة عند القراءة)
//   ٥) كل بند بلغتين (label + label_en إنجليزي نضيف)
// ============================================================================
const CP = require('../clientprice');
const AR = /[\u0600-\u06FF]/;

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const four = (r) => r.components.filter((c) => CP.BEARER_COMPONENTS.includes(c.key));
const at = (r, k) => four(r).find((c) => c.key === k) || {};
const build = (input, ctx) => CP.buildPrice(Object.assign({ supplier_price: 1000 }, input), ctx || {});

console.log('— ١) الأربعة مستقلين —');
{
  const s = build({ loading_detention: 500, unloading_detention: 700, loading_fee: 300, unloading_fee: 450,
    bearers: { loading_detention: 'العميل', unloading_detention: 'العميل', loading_fee: 'العميل', unloading_fee: 'العميل' } });
  eq(four(s).length, 4, 'أربع بنود');
  eq(at(s, 'loading_detention').value, 500, 'عطلة تحميل ٥٠٠');
  eq(at(s, 'unloading_detention').value, 700, 'عطلة تفريغ ٧٠٠');
  eq(at(s, 'loading_fee').value, 300, 'مصاريف تحميل ٣٠٠');
  eq(at(s, 'unloading_fee').value, 450, 'مصاريف تفريغ ٤٥٠');
  eq(s.client_borne, 1950, 'المجموع على العميل ١٬٩٥٠');
  const det = at(s, 'loading_detention').value + at(s, 'unloading_detention').value;
  eq(det, 1200, 'عطلة (تحميل + تفريغ) = ١٬٢٠٠');
  const fee = at(s, 'loading_fee').value + at(s, 'unloading_fee').value;
  eq(fee, 750, 'مصاريف (تحميل + تفريغ) = ٧٥٠');
  eq(s.warnings.length, 0, 'مفيش تحذيرات');
  // كل واحد لوحده: تغيير بند ما بيغيّرش التاني
  const one = build({ loading_detention: 500, bearers: { loading_detention: 'العميل' } });
  eq(one.client_borne, 500, 'بند واحد بس ⇒ ٥٠٠');
  eq(at(one, 'unloading_detention').value, 0, 'التاني فضل صفر');
}

console.log('— ٢) المتحمّل هو اللي بيحدد —');
{
  const s = build({ loading_detention: 500, unloading_detention: 700, loading_fee: 300, unloading_fee: 450,
    bearers: { loading_detention: 'العميل', unloading_detention: 'الشركة', loading_fee: 'المورد', unloading_fee: '' } });
  eq(at(s, 'loading_detention').bearer, 'client', 'عطلة تحميل على العميل ⇒ داخل');
  eq(at(s, 'unloading_detention').bearer, 'dizel', 'عطلة تفريغ على الشركة ⇒ بره');
  eq(at(s, 'loading_fee').bearer, 'owner', 'مصاريف تحميل على المورد ⇒ بره');
  eq(at(s, 'unloading_fee').bearer, null, 'مصاريف تفريغ من غير متحمّل ⇒ ماتحددش');
  eq(s.client_borne, 500, 'الداخل في سعر العميل ٥٠٠ بس');
  eq(s.warnings.length, 1, 'تحذير واحد');
  ok(/مصاريف تفريغ/.test(s.warnings[0] || ''), 'التحذير بيسمّي البند', s.warnings[0]);
  // متحمّل غير معروف = زي الفاضي
  const bad = build({ loading_fee: 300, bearers: { loading_fee: 'حد تاني' } });
  eq(at(bad, 'loading_fee').bearer, null, 'متحمّل غير معروف = ماتحددش');
  eq(bad.client_borne, 0, 'ومابيدخلش سعر العميل');
  // مبلغ صفر ومتحمّله العميل = مش داخل
  eq(build({ loading_fee: 0, bearers: { loading_fee: 'العميل' } }).client_borne, 0, 'مبلغ ٠ ⇒ مش داخل');
}

console.log('— ٣) النقلة القديمة (c_overnight) —');
{
  const legacy = CP.fromOperation({ supplier_price: 1000, c_overnight: 800, qty: 1 }, {});
  const ex = (legacy.components || []).find((c) => c.key === 'extras') || {};
  eq(ex.value, 800, 'القديم ٨٠٠ زي ما هو في الإضافات');
  // M-436: سعر العميل = T = B (١٬٠٠٠ ÷ ٠٫٨٠ = ١٬٢٥٠) + إداري ٣٪ (٣٧٫٥٠) = ١٬٢٨٧٫٥٠، والإضافات ٨٠٠ **مارّة** عليه.
  //   كان التوقع ١٬٠٠٠ + ٨٠٠ + عمولة — موديل «العمولة والإداري فوق السعر» اللي اتلغى بقرار M-436.
  eq(legacy.client_price, 1287.5, 'سعر العميل = T (١٬٢٨٧٫٥٠) والإضافات ٨٠٠ مارّة عليه — مش جوّه السعر');
  eq(four(legacy).every((c) => !(c.value > 0)), true, 'مفيش بنود جديدة متقرأة في القديمة');
  ok(!(legacy.warnings || []).some((w) => /المتحمّل مش متسجل/.test(w)), 'مفيش تحذير متحمّل على نقلة قديمة');
}

console.log('— ٤) مفردات المتحمّل —');
{
  eq(at(build({ loading_fee: 100, bearers: { loading_fee: 'العميل' } }), 'loading_fee').bearer, 'client', 'العميل');
  eq(at(build({ loading_fee: 100, bearers: { loading_fee: 'الشركة' } }), 'loading_fee').bearer, 'dizel', 'الشركة');
  eq(at(build({ loading_fee: 100, bearers: { loading_fee: 'المورد' } }), 'loading_fee').bearer, 'owner', 'المورد');
  // القديم مقبول عند القراءة
  eq(at(build({ loading_fee: 100, bearers: { loading_fee: 'المالك' } }), 'loading_fee').bearer, 'owner', 'المالك (قديم) ⇒ owner');
  eq(at(build({ loading_fee: 100, bearers: { loading_fee: 'ديزل' } }), 'loading_fee').bearer, 'dizel', 'ديزل (قديم) ⇒ dizel');
}

console.log('— ٥) الترجمة: كل بند جديد بلغتين —');
{
  const s = build({});
  for (const k of CP.BEARER_COMPONENTS) {
    const c = at(s, k);
    ok(!!c.label && AR.test(c.label), 'عربي موجود: ' + k);
    ok(!!c.label_en && !AR.test(c.label_en), 'إنجليزي نضيف: ' + k, c.label_en);
  }
}

console.log(fails ? ('\nFAILED ' + fails) : '\nALL OK');
process.exit(fails ? 1 : 0);
