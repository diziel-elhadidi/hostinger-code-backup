'use strict';
// ============================================================================
// DWELL-FEE-NOT-INVOICED — بند من الموانع (قرار محمد ٢٥ ديسمبر ٢٠٢٦: «وصّلها لسطر الفاتورة»)
//   العيب: العطلة/البيانة بتتحسب وتتخزن في operations.dwell_fee (dwell.js)، ومفيش حاجة بتنادي
//   dwell.invoiceLines — فالعميل مكانش بيتحاسب عليها أبدًا.
//   الإصلاح: invoices.linesFor() بقت تضم سطور العطلة (بنفس حساب dwell.js) على إجمالي الفاتورة.
//   node test/dwell-fee-invoiced.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(Math.abs(+g - +w) < 0.011, l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

const SETTINGS = { free_load_hours: 6, free_unload_hours: 6, dwell_block_hours: 6, dwell_block_fee_egp: 500 };
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => SETTINGS, audit: () => {}, bump: () => {}, now: () => '2026-12-25T09:00:00Z', noTest: () => '',
});
stub('../pricelayer', { adminPct: () => 0, splitPrice: () => ({ ok: true }), premiumOf: () => 0, insuranceGuard: () => ({ ok: true }) });

// نقلة ١٠٠٠٠: وصل التحميل ٨:٠٠ وخلص بعد ٢٠ ساعة (١٤ ساعة زيادة عن السماح ٦) ⇒ ٣ بلوكات × ٥٠٠
const dwellJson = JSON.stringify({ marks: { load_arrived: { at: '2026-12-10T08:00:00Z' }, load_done: { at: '2026-12-11T04:00:00Z' } } });
const op = { code: 'OP-DW', client: 'CL-1', truck: 'T-1', status: 'تم التسليم', c_cur: 'جنيه', c_rate: 1000, _qc: 10, c_calc: 'بالوزن (طن)', client_price: 10000, c_det: 0, c_overnight: 0, c_road: 0, dwell_json: dwellJson, need_waybill: 'لا' };
const INV = require('../invoices');
const DW = require('../dwell');
const dw = DW.invoiceLines(op);
ok(dw.total > 0, 'DWELL: العطلة بتتحسب على النقلة (dwell.invoiceLines)', JSON.stringify(dw.total));

const r = INV.linesFor(op);
const dwellLines = (r.lines || []).filter((l) => /عطلة/.test(String(l.description || '')));
ok(dwellLines.length > 0, 'DWELL-FEE-NOT-INVOICED: العطلة بقت سطر في الفاتورة (كانت مش بتوصل خالص)');
same(r.dwell_total, dw.total, 'DWELL-FEE-NOT-INVOICED: مجموع سطور العطلة = حساب dwell نفسه');
same(r.subtotal, 10000 + dw.total, 'DWELL-FEE-NOT-INVOICED: إجمالي الفاتورة زاد بمقدار العطلة (١٠٠٠٠ + ' + dw.total + ')');
ok(dwellLines.every((l) => Math.abs(+l.line_total) > 0), 'DWELL-FEE-NOT-INVOICED: سطور العطلة بمبالغ موجبة');

// نقلة من غير عطلة: مفيش سطر ولا زيادة في الإجمالي (مفيش أثر على الشغل السليم)
const plain = Object.assign({}, op, { code: 'OP-OK', dwell_json: JSON.stringify({ marks: { load_arrived: { at: '2026-12-10T08:00:00Z' }, load_done: { at: '2026-12-10T10:00:00Z' } } }) });
const r2 = INV.linesFor(plain);
same(r2.dwell_total, 0, 'DWELL-FEE-NOT-INVOICED: نقلة في السماح — مفيش عطلة');
same(r2.subtotal, 10000, 'DWELL-FEE-NOT-INVOICED: وإجماليها زي ما هو ١٠٠٠٠');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'DWELL-FEE-NOT-INVOICED: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
