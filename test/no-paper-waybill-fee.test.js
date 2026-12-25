'use strict';
// ============================================================================
// NO-PAPER-WAYBILL-FEE — بند من الموانع · قرار محمد ٢٥ ديسمبر ٢٠٢٦:
//   «الـ٢٥٠ مصاريف توصيل بتتحصّل من العميل **بس لو طلب إن الورق يوصله**، مش رسم إجباري على كل بوليصة».
//   اللي بيتحقق: سطر «رسم بوليصة ورقية» بيظهر **بس** لما need_waybill = نعم وحالة الورق مش «غير مطلوبة»،
//   وما بيظهرش على بوليصة إلكترونية، والسعر من الإعدادات (paper_bol_fee) والافتراضي ٢٥٠.
//   node test/no-paper-waybill-fee.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(Math.abs(+g - +w) < 0.011, l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

let SETTINGS = {};
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => SETTINGS, audit: () => {}, bump: () => {}, now: () => '2026-12-25T09:00:00Z', noTest: () => '',
});
stub('../pricelayer', { adminPct: () => 0, splitPrice: () => ({ ok: true }), premiumOf: () => 0, insuranceGuard: () => ({ ok: true }) });
const INV = require('../invoices');
const base = { code: 'OP-WB', client: 'CL-1', truck: 'T-1', status: 'تم التسليم', c_cur: 'جنيه', c_rate: 1000, _qc: 10, c_calc: 'بالوزن (طن)', client_price: 10000, c_det: 0, c_overnight: 0, c_road: 0 };
const feeOf = (r) => (r.lines || []).filter((l) => /بوليصة ورقية/.test(String(l.description || ''))).reduce((a, l) => a + (+l.line_total || 0), 0);

// ١) العميل طلب الورق ⇒ ٢٥٠ على الفاتورة
const asked = INV.linesFor(Object.assign({}, base, { need_waybill: 'نعم', paper_waybill_status: 'مطلوبة' }));
same(feeOf(asked), 250, 'NO-PAPER-WAYBILL: العميل طلب الورق ⇒ رسم ٢٥٠ على الفاتورة');
same(asked.subtotal, 10250, 'NO-PAPER-WAYBILL: الإجمالي ١٠٢٥٠ (١٠٠٠٠ + ٢٥٠)');

// ٢) بوليصة إلكترونية (مش طالب ورق) ⇒ صفر
const electronic = INV.linesFor(Object.assign({}, base, { need_waybill: 'لا', paper_waybill_status: '' }));
same(feeOf(electronic), 0, 'NO-PAPER-WAYBILL: مش طالب ورق ⇒ مفيش رسم (مش إجباري على كل بوليصة)');
same(electronic.subtotal, 10000, 'NO-PAPER-WAYBILL: الإجمالي ١٠٠٠٠ زي ما هو');

// ٣) طلب ورق بعدين قال «غير مطلوبة» ⇒ صفر
const cancelled = INV.linesFor(Object.assign({}, base, { need_waybill: 'نعم', paper_waybill_status: 'غير مطلوبة' }));
same(feeOf(cancelled), 0, 'NO-PAPER-WAYBILL: الورق اتلغى («غير مطلوبة») ⇒ مفيش رسم');

// ٤) السعر من الإعدادات
SETTINGS = { paper_bol_fee: 300 };
const custom = INV.linesFor(Object.assign({}, base, { need_waybill: 'نعم', paper_waybill_status: 'مطلوبة' }));
same(feeOf(custom), 300, 'NO-PAPER-WAYBILL: السعر من الإعدادات (paper_bol_fee = ٣٠٠)');
SETTINGS = {};

console.log('\n' + (fails ? '✗ فشل ' + fails : 'NO-PAPER-WAYBILL-FEE: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
