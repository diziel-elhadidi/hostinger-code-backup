'use strict';
// ============================================================================
// test/JOURNAL-SHORTAGE-WITH-INVOICE.test.js — JOURNAL-SHORTAGE-NOT-DEDUCTED (صف ٢٥٨٨)
//   «عجز العميل مش بيتخصم من قيد فاتورته لما النقلة ليها فاتورة»
//
//   المسار من غير فاتورة (journal.js): صافي الإيراد = client_price − العجز.
//   المسار اللي فيه فاتورة: صافي الإيراد = صافي الفاتورة بالحرف (قرار محمد ١٩ ديسمبر: «الفاتورة هي المرجع»)،
//   والفاتورة نفسها بتتحسب على client_price من غير خصم العجز (invoices.js) ⇒ العجز مش في الفاتورة ولا في القيد.
//
//   التيست بيقيس الرقمين جنب بعض: نقلة بعجز ١٠٠٠ من غير فاتورة، ونفسها بفاتورة ١٠٠٠٠.
//   node test/JOURNAL-SHORTAGE-WITH-INVOICE.test.js
// ============================================================================
const H = require('./_evharness').boot('jshort');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-SH', name: 'عميل العجز', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000931' });
  H.ins('parties', { code: 'SP-SH', name: 'مورد العجز', type: 'مورد', kind: 'supplier', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000932' });
  H.ins('trucks', { code: 'TR-SH', plate: 'SH-9', supplier: 'SP-SH', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-SH', client: 'CL-SH', status: 'تم الاتفاق', approval: 'معتمد', date: today, price: 10000, currency: 'EGP', pay_terms: 'نقدي', from_place: 'القاهرة', to_place: 'أسيوط' });
  const opBase = { offer: 'OF-SH', truck: 'TR-SH', supplier: 'SP-SH', status: 'تم التسليم', approval: 'معتمد', start_date: today, tons: 5, c_rate: 10000, client_price: 10000, supplier_price: 7000, currency: 'EGP', c_currency: 'EGP', s_currency: 'EGP', calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 };
  H.ins('operations', Object.assign({ code: 'OP-SH1' }, opBase));
  H.ins('operations', Object.assign({ code: 'OP-SH2' }, opBase));
  H.ins('shortages', { code: 'SH-1', date: today, status: 'معتمد', operation: 'OP-SH1', qty: 1, c_amount: 1000, s_amount: 0, created_at: D.now() });
  H.ins('shortages', { code: 'SH-2', date: today, status: 'معتمد', operation: 'OP-SH2', qty: 1, c_amount: 1000, s_amount: 0, created_at: D.now() });
  H.ins('invoices', { invoice_no: 'INV-SH2', op_code: 'OP-SH2', party: 'CL-SH', status: 'صادرة', subtotal: 10000, vat_amount: 0, total: 10000, issue_date: today, date: today, created_at: D.now(), created_by: 'qa' });
  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }

  const comp = require('../compute').computeAll();
  const o1 = comp.maps.ops.get('OP-SH1') || {}, o2 = comp.maps.ops.get('OP-SH2') || {};
  ok(Number(o1.c_short) === 1000 && Number(o2.c_short) === 1000, '٠) النقلتين عليهم عجز ١٠٠٠ معتمد', JSON.stringify([o1.c_short, o2.c_short]));

  const entries = require('../journal').build({ showTest: true });
  ok(Array.isArray(entries), '٠) build رجّع قيود', typeof entries);
  const of = (op) => (entries || []).filter((e) => String(e.operation || '') === op);
  const woCredit = (rows) => rows.filter((e) => /فاتورة العميل|إضافات وخصومات العميل/.test(String(e.text || '')))
    .reduce((s, e) => s + e.lines.filter((l) => /أعمال جارية|إيراد/.test(String(l.group || ''))).reduce((t, l) => t + (Number(l.credit) || 0), 0), 0);

  const e1 = of('OP-SH1'), e2 = of('OP-SH2');
  ok(e1.length > 0, '٠) في قيد للعميل على النقلة بدون فاتورة', e1.length);
  ok(e2.length > 0, '٠) وفي قيد على النقلة بفاتورة', e2.length);
  const w1 = woCredit(e1), w2 = woCredit(e2);
  ok(Math.abs(w1 - 9000) < 0.02, '١) من غير فاتورة: الإيراد = ١٠٠٠٠ − عجز ١٠٠٠ = ٩٠٠٠', 'w=' + w1);
  ok(Math.abs(w2 - 9000) < 0.02, '٢) بفاتورة: الإيراد لازم = ٩٠٠٠ كمان (العجز يتخصم) — ده اللي البند بيقوله', 'w=' + w2 + ' · بدون=' + w1);

  H.done(null, { pass: checks - fails, fail: fails });
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); H.done(null, { pass: checks - fails, fail: fails + 1 }); });
