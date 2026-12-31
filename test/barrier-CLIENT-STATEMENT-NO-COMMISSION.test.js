'use strict';
// ============================================================================
// test/barrier-CLIENT-STATEMENT-NO-COMMISSION.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: «كشف العميل وفاتورته: عمود «عمولة» اتشال، النولون لكل وحدة = الإجمالي ÷ الكمية،
//   والمصاريف الإدارية سطر مستقل».
//   الفحص على مولّد سطور الفاتورة الحقيقي (invoices.linesFor) بمكوّنات الدالة الواحدة.
//   node test/barrier-CLIENT-STATEMENT-NO-COMMISSION.test.js
// ============================================================================
const B = require('./_barrier').boot('statement-no-commission');
const T = require('./_barrier').harness('CLIENT-STATEMENT-NO-COMMISSION');
const IV = require('../invoices');

const qty = 30;
const op = {
  code: 'OP-ST1', c_cur: 'جنيه', _qc: qty, qty_plan: qty, c_calc: 'بالطن',
  c_rate: 400, client_price: 12000, cp_admin: 360, commission_amt: 500,
  cp_components: [
    { key: 'supplier_price', label: 'سعر العربية', value: 10000, source: 'x' },
    { key: 'commission', label: 'عمولة ديزل', value: 500, pct: 0.07 },
    { key: 'admin', label: 'مصاريف إدارية', value: 360, pct: 0.03 },
    { key: 'vat', label: 'ضريبة', value: 1730.4 },
  ],
};
const res = IV.linesFor(op);
const lines = Array.isArray(res) ? res : (res && Array.isArray(res.lines) ? res.lines : []);
const descs = lines.map((l) => String(l.description || ''));

T.ok(lines.length > 0, 'الفاتورة فيها سطور', descs);
T.ok(!descs.some((d) => /عمولة/.test(d)), 'مفيش سطر «عمولة» على فاتورة العميل', descs);
const freight = lines.find((l) => /^(نولون النقل|قيمة النقل)/.test(String(l.description || '')));
T.ok(!!freight, 'فيه سطر نولون', descs);
T.ok(freight && freight.line_total > 0, 'النولون موجود بمبلغ موجب', freight);
T.ok(freight && freight.qty === qty, 'النولون عليه الكمية (٣٠)', freight && freight.qty);
T.ok(freight && Math.abs(freight.unit_price * freight.qty - freight.line_total) < 0.01,
  'سعر الوحدة × الكمية = إجمالي السطر (الإجمالي ÷ الكمية)', freight && { up: freight.unit_price, q: freight.qty, tot: freight.line_total });
T.ok(lines.filter((l) => l.qty > 0).every((l) => Math.abs(Number(l.unit_price) * Number(l.qty) - Number(l.line_total)) < 0.02),
  'كل سطر فيه كمية: سعر الوحدة × الكمية = الإجمالي', lines.map((l) => [l.description, l.qty, l.unit_price, l.line_total]));
const admin = lines.find((l) => /إدار/.test(String(l.description || '')));
T.ok(!!admin, 'المصاريف الإدارية سطر مستقل', descs);
T.ok(admin && Math.abs(admin.line_total - 360) < 0.01, 'الإداري ٣٦٠ على سطر لوحده', admin);
T.done();
