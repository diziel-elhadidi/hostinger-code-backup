'use strict';
// ============================================================================
// INVOICE-ADMIN-NOT-TWICE-1229 — «الإداري مايتحسبش مرتين» في الفاتورة.
//   مصدر القرار: main ١١:٥٦م ٢٨ ديسمبر (١) + ١:١١ص ٢٩ ديسمبر («الإجمالي الصح مش دليل — لازم كل بند يطابق»).
//   العيب: `invoices.js` كان بيمرّر لـ`splitPrice` سعر العميل **وفيه الإداري**، فالدالة بتحسبه تاني
//     ⇒ `split.invoice` يطلع +٣٪ (مقاس: 51,500 ⇒ 53,045 · 52,000 ⇒ 53,560).
//   الإصلاح: أساس التوزيع = **سطر النولون من `linesFor` نفسه** (من غير الإداري)، والرسوم المارّة
//     (مصروفات/عطلة/بوليصة) بتمشي `passThrough` — بتزيد الإجمالي ومش من حق حد.
//   الأرقام اليدوية (النقلة المرجعية ٥٠٬٠٠٠ · مورد ٤٠٬٠٠٠ · إداري ٣٪ = ١٬٥٠٠ · ضريبة ١٤٪):
//     A عادية:  نولون 50,000 · إداري 1,500 · إجمالي 51,500 · بعد الضريبة 51,500 × 1.14 = 58,710
//     B مصروفات 500: نولون 50,000 · إداري 1,500 · مارّة 500 · إجمالي 52,000 · 52,000 × 1.14 = 59,280
//     C تأمين 6,500 مسجّل: نفس A (القسط مدفون في الريت) ⇒ 51,500 · 58,710
//   node test/invoice-admin-not-twice-1229.test.js
// ============================================================================
const H = require('./_evharness').boot('invadmin2');
const _ok0 = H.ok.bind(H);
const ok = (c, l, x) => _ok0(c, 'INVOICE-ADMIN-NOT-TWICE: ' + l, x);
const INV = require('../invoices');
const PL = require('../pricelayer');
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

const CASES = [
  { name: 'A عادية', op: { code: 'OP-A', c_rate: 50000, supplier_price: 40000, qty_plan: 1, c_calc: 'trip_lump', c_cur: 'جنيه', case_key: 'single' },
    freight: 50000, admin: 1500, pass: 0, subtotal: 51500, vat: 58710 },
  { name: 'B مصروفات', op: { code: 'OP-B', c_rate: 50000, supplier_price: 40000, qty_plan: 1, c_calc: 'trip_lump', c_cur: 'جنيه', case_key: 'single', c_road: 300, c_overnight: 200 },
    freight: 50000, admin: 1500, pass: 500, subtotal: 52000, vat: 59280 },
  { name: 'C تأمين', op: { code: 'OP-C', c_rate: 50000, supplier_price: 40000, qty_plan: 1, c_calc: 'trip_lump', c_cur: 'جنيه', case_key: 'single', ins_price: 6500 },
    freight: 50000, admin: 1500, pass: 0, subtotal: 51500, vat: 58710 },
];

for (const c of CASES) {
  const L = INV.linesFor(c.op);
  // ١) الفاتورة بتفصّل: النولون الصافي والإداري والمارّة — مش استنتاج بقسمة
  ok(r2(L.freight) === c.freight, c.name + ' — أساس التوزيع (النولون) = ' + c.freight, L.freight);
  ok(r2(L.admin) === c.admin, c.name + ' — الإداري سطر = ' + c.admin, L.admin);
  ok(r2(L.pass_through) === c.pass, c.name + ' — الرسوم المارّة = ' + c.pass, L.pass_through);
  ok(r2(L.subtotal) === c.subtotal, c.name + ' — إجمالي الفاتورة قبل الضريبة = ' + c.subtotal, L.subtotal);
  ok(r2(L.subtotal * 1.14) === c.vat, c.name + ' — بعد الضريبة ١٤٪ = ' + c.vat, r2(L.subtotal * 1.14));

  // ٢) الدالة على أساس النولون: الإجمالي والنصيب — بند بند
  const sp = PL.splitPrice(L.freight, 'single', 40000, 0, null, { passThrough: L.pass_through, commissionBase: null });
  ok(!!sp && sp.ok, c.name + ' — splitPrice رجعت نتيجة صالحة', sp && sp.code);
  ok(r2(sp.invoice) === r2(L.freight + L.admin), c.name + ' — إجمالي الدالة = النولون + الإداري (مفيش ٣٪ زيادة)', { inv: sp.invoice, expect: r2(L.freight + L.admin) });
  ok(r2(sp.admin) === c.admin, c.name + ' — الإداري جوّه الدالة = ' + c.admin + ' (مااتحسبش مرتين)', sp.admin);
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد): المالك بياخد سعر العربية **− ٢٠٪** (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through)،
  //   مش سعر المورد كامل. التوقع بيتحسب من النسب السارية، مش رقم مكتوب.
  const _ownPct = r2((PL.ratesFor('single').comm_pct + (+PL.insuranceReservePct ? +PL.insuranceReservePct() : 0.13)));
  ok(r2(sp.cost_budget) === r2(40000 * (1 - _ownPct)), c.name + ' — نصيب العربية = سعر المورد − ' + Math.round(_ownPct * 100) + '٪ = ' + r2(40000 * (1 - _ownPct)), sp.cost_budget);
  ok(r2((sp.invoice || 0) + (L.pass_through || 0)) === c.subtotal, c.name + ' — الدالة + المارّة = إجمالي الفاتورة', { fromFn: r2((sp.invoice || 0) + (L.pass_through || 0)), subtotal: c.subtotal });

  // ٣) الضابط: تمرير السعر **بالإداري جوّه** (العيب القديم) لازم يطلع أغلى ٣٪ — فالفحص بيمسك الحالة
  const bad = PL.splitPrice(r2(L.freight + L.admin), 'single', 40000, 0, null, { passThrough: L.pass_through, commissionBase: null });
  ok(r2(bad.invoice) === r2(c.subtotal + r2(c.subtotal * 0.03)) || r2(bad.invoice) > r2(sp.invoice),
    c.name + ' — الضابط: الأساس بالإداري بيدي +٣٪ (ده اللي كان بيحصل)', { bad: bad.invoice, good: sp.invoice });
}

H.done();
