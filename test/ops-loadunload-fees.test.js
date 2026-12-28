'use strict';
// ============================================================================
// test/ops-loadunload-fees.test.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282143390): مصاريف تحميل · مصاريف تفريغ · عطلة تحميل · عطلة تفريغ
//   node test/ops-loadunload-fees.test.js
// بيثبت:
//   ١) الأربعة بيتحسبوا مستقلين (كل مبلغ لوحده)
//   ٢) المتحمّل بيحدد: العميل ⇒ داخل سعر العميل · الشركة/المورد ⇒ بره · الفاضي ⇒ بره + تحذير
//   ٣) النقلة القديمة (c_overnight بس) بتتقرا زي ما هي بالحرف ومبتتكسرش
//   ٤) سطور الفاتورة: القديم سطر «بياتات» واحد، والجديد سطر لكل بند على العميل
//   ٥) كل بند جديد متولّد بلغتين (label + label_en إنجليزي نضيف)
// ============================================================================

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const OF = require('../opsfees');
const AR = /[\u0600-\u06FF]/;

console.log('— ١) الأربعة مستقلين —');
{
  const s = OF.split({ c_overnight_load: 500, c_overnight_unload: 700, c_load_fee: 300, c_unload_fee: 450,
    dwell_load_bearer: 'العميل', dwell_unload_bearer: 'العميل', load_fee_bearer: 'العميل', unload_fee_bearer: 'العميل' });
  eq(s.rows.length, 4, 'أربع بنود');
  eq(s.rows[0].amount, 500, 'بياتات تحميل ٥٠٠');
  eq(s.rows[1].amount, 700, 'بياتات تفريغ ٧٠٠');
  eq(s.rows[2].amount, 300, 'مصاريف تحميل ٣٠٠');
  eq(s.rows[3].amount, 450, 'مصاريف تفريغ ٤٥٠');
  eq(s.client_items, 1950, 'المجموع على العميل ١٬٩٥٠');
  eq(s.client_total_by_kind.overnight, 1200, 'بياتات (تحميل + تفريغ) = ١٬٢٠٠');
  eq(s.client_total_by_kind.fee, 750, 'مصاريف (تحميل + تفريغ) = ٧٥٠');
  ok(!s.legacy, 'مش نقلة قديمة');
  eq(s.warnings.length, 0, 'مفيش تحذيرات');
  // كل واحد لوحده: تغيير بند ما بيغيّرش التاني
  const one = OF.split({ c_overnight_load: 500, dwell_load_bearer: 'العميل' });
  eq(one.client_items, 500, 'بند واحد بس ⇒ ٥٠٠');
  eq(one.rows[1].amount, 0, 'التاني فضل صفر');
}

console.log('— ٢) المتحمّل هو اللي بيحدد —');
{
  const s = OF.split({ c_overnight_load: 500, c_overnight_unload: 700, c_load_fee: 300, c_unload_fee: 450,
    dwell_load_bearer: 'العميل', dwell_unload_bearer: 'الشركة', load_fee_bearer: 'المورد', unload_fee_bearer: '' });
  eq(s.rows[0].on_client, true, 'بياتات تحميل على العميل ⇒ داخل');
  eq(s.rows[1].on_client, false, 'بياتات تفريغ على الشركة ⇒ بره');
  eq(s.rows[2].on_client, false, 'مصاريف تحميل على المورد ⇒ بره');
  eq(s.rows[3].on_client, false, 'مصاريف تفريغ من غير متحمّل ⇒ بره');
  eq(s.client_items, 500, 'الداخل في سعر العميل ٥٠٠ بس');
  eq(s.rows[3].missing_bearer, true, 'البند بلا متحمّل متسجّل كتحذير');
  eq(s.warnings.length, 1, 'تحذير واحد');
  ok(/مصاريف تفريغ/.test(s.warnings[0]), 'التحذير بيسمّي البند', s.warnings[0]);
  // متحمّل غير معروف = زي الفاضي
  const bad = OF.split({ c_load_fee: 300, load_fee_bearer: 'حد تاني' });
  eq(bad.rows[2].bearer, '', 'متحمّل غير معروف = ماتحددش');
  eq(bad.rows[2].on_client, false, 'ومابيدخلش سعر العميل');
  // مبلغ صفر ومتحمّله العميل = مش داخل
  eq(OF.split({ c_load_fee: 0, load_fee_bearer: 'العميل' }).rows[2].on_client, false, 'مبلغ ٠ ⇒ مش داخل');
}

console.log('— ٣) النقلة القديمة (c_overnight) —');
{
  const s = OF.split({ c_overnight: 800, c_rate: 1500 });
  ok(s.legacy, 'اتقرأت كنقلة قديمة');
  eq(s.legacy_amount, 800, 'القديم ٨٠٠ زي ما هو');
  eq(s.client_extra, 800, 'بيتضاف لسعر العميل ٨٠٠ بالحرف');
  eq(s.client_items, 0, 'مفيش بنود جديدة');
  eq(s.rows[0].amount, 0, 'الحقل الجديد مش متقرأ في القديمة');
  eq(s.rows[0].missing_bearer, false, 'مفيش تحذير متحمّل على نقلة قديمة');
  const lines = OF.invoiceLines({ c_overnight: 800 });
  eq(lines.length, 1, 'سطر واحد في الفاتورة');
  eq(lines[0].description, 'بياتات', 'السطر اسمه «بياتات» زي ما كان');
  eq(lines[0].line_total, 800, 'بقيمته ٨٠٠');
  // لو النقلة القديمة مالهاش بياتات خالص
  eq(OF.split({}).client_extra, 0, 'من غير بياتات ⇒ صفر');
  eq(OF.invoiceLines({}).length, 0, 'من غير سطر بياتات');
}

console.log('— ٤) القديم مع الجديد: الجديد هو اللي يمشي —');
{
  const s = OF.split({ c_overnight: 800, c_overnight_load: 500, dwell_load_bearer: 'العميل' });
  ok(!s.legacy, 'وجود حقل جديد بيحوّلها للنظام الجديد');
  eq(s.legacy_amount, 0, 'القديم مااتحسبش (مفيش حساب مرتين)');
  eq(s.client_extra, 500, 'الداخل ٥٠٠ بس');
  const lines = OF.invoiceLines({ c_overnight: 800, c_overnight_load: 500, dwell_load_bearer: 'العميل' });
  eq(lines.length, 1, 'سطر واحد للبند الجديد');
  eq(lines[0].description, 'بياتات تحميل', 'اسمه «بياتات تحميل»');
}

console.log('— ٥) الترجمة: كل بند جديد بلغتين —');
{
  for (const it of OF.ITEMS) {
    ok(!!it.label && AR.test(it.label), 'عربي موجود: ' + it.key);
    ok(!!it.label_en && !AR.test(it.label_en), 'إنجليزي نضيف: ' + it.key, it.label_en);
    ok(!!it.bearer_key && OF.BEARERS.indexOf('العميل') >= 0, 'مفتاح متحمّل موجود: ' + it.key);
  }
  const lines = OF.invoiceLines({ c_overnight_load: 500, c_load_fee: 300, dwell_load_bearer: 'العميل', load_fee_bearer: 'العميل' });
  eq(lines.length, 2, 'سطرين');
  ok(lines.every((l) => l.description_en && !AR.test(l.description_en)), 'كل سطر ليه إنجليزي نضيف');
}

console.log(fails ? ('\nFAILED ' + fails) : '\nALL OK');
process.exit(fails ? 1 : 0);
