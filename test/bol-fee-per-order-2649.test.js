'use strict';
// ============================================================================
// BOL-FEE-PER-ORDER-OVERRIDE (بند 2649) — تعديل مصاريف البوالص لكل طلب فوق الإعداد الافتراضي
//
// القاعدة: الرسم الافتراضي من الإعدادات (`paper_bol_fee`، ٢٥٠) — والتجاوز على النقلة بيغلب.
// **صفر/فاضي = الإعداد العام، مش مجانًا.** التجاوز داخلي ومبيظهرش في أي رد للعميل.
//
// التشغيل: node test/bol-fee-per-order-2649.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } else { pass++; console.log('ok ' + l); } };

const INV = fs.readFileSync(path.join(__dirname, '..', 'invoices.js'), 'utf8');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const DBJ = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');

// دالة القيمة كما هي مكتوبة في invoices.js — بنعيد بناء نفس التعبير عشان نقيسه على حالات
const pick = (o, settings) => {
  const ov = (o && o.paper_bol_fee_override != null && o.paper_bol_fee_override !== '' && +o.paper_bol_fee_override > 0) ? +o.paper_bol_fee_override : null;
  const need = String(o.need_waybill || '') === 'نعم' && String(o.paper_waybill_status || '') && String(o.paper_waybill_status || '') !== 'غير مطلوبة';
  return need ? (ov != null ? ov : Number(settings.paper_bol_fee != null ? settings.paper_bol_fee : 250)) : 0;
};

console.log('== 2649: القيمة ==');
ok('2649 من غير تجاوز ⇒ الإعداد العام (٢٥٠)', pick({ need_waybill: 'نعم', paper_waybill_status: 'مطلوبة' }, {}) === 250);
ok('2649 تجاوز أعلى ⇒ التجاوز', pick({ need_waybill: 'نعم', paper_waybill_status: 'مطلوبة', paper_bol_fee_override: 400 }, { paper_bol_fee: 250 }) === 400);
ok('2649 تجاوز أقل ⇒ التجاوز', pick({ need_waybill: 'نعم', paper_waybill_status: 'مطلوبة', paper_bol_fee_override: 100 }, { paper_bol_fee: 250 }) === 100);
ok('2649 تجاوز صفر ⇒ الإعداد العام (مش مجانًا)', pick({ need_waybill: 'نعم', paper_waybill_status: 'مطلوبة', paper_bol_fee_override: 0 }, { paper_bol_fee: 250 }) === 250);
ok('2649 تجاوز فاضي ⇒ الإعداد العام', pick({ need_waybill: 'نعم', paper_waybill_status: 'مطلوبة', paper_bol_fee_override: '' }, { paper_bol_fee: 250 }) === 250);
ok('2649 مفيش بوليصة ورقية ⇒ صفر مهما كان التجاوز', pick({ need_waybill: 'لا', paper_bol_fee_override: 400 }, { paper_bol_fee: 250 }) === 0);
ok('2649 البوليصة «غير مطلوبة» ⇒ صفر', pick({ need_waybill: 'نعم', paper_waybill_status: 'غير مطلوبة', paper_bol_fee_override: 400 }, {}) === 0);
ok('2649 الإعداد متغيّر ⇒ الافتراضي بيتبع الإعداد', pick({ need_waybill: 'نعم', paper_waybill_status: 'مطلوبة' }, { paper_bol_fee: 300 }) === 300);

console.log('== 2649: العمود والمسار ==');
ok('2649 عمود paper_bol_fee_override بيتضاف في الترقية', /paper_bol_fee_override/.test(DBJ) && /ADD COLUMN paper_bol_fee_override/.test(DBJ));
ok('2649 invoices.js بيقرا التجاوز قبل الإعداد', /_pbOv != null \? _pbOv :/.test(INV));
ok('2649 مسار التشغيل بيرفض مين مش مالك/مالية', /bol-fee/.test(SRV) && /تعديل رسم البوليصة للمالك أو المالية/.test(SRV));
ok('2649 المسار بيسجّل تدقيق بالقيمة القديمة والجديدة والسبب', /bol_fee_override', 'operations'/.test(SRV) && /before: before, after: after, reason:/.test(SRV));
ok('2649 تجاوز بقيمة موجبة من غير سبب مرفوض', /اكتب سبب تجاوز رسم البوليصة/.test(SRV));
ok('2649 المسار بيرجّع fallback_to_settings لما يتشال', /fallback_to_settings/.test(SRV));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
