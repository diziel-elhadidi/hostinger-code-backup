'use strict';
// INVOICE-NOT-IN-LEDGER — فاتورة العميل للنقلة بتتقيد في الدفتر: قيد «فاتورة عميل» بمبلغ الفاتورة،
// متوازن (مدين العميل / دائن الإيراد + الضريبة)، ومربوط برقم الفاتورة والنقلة.
const N = require('./_named')('INVOICE-NOT-IN-LEDGER');
const H = require('./_evharness').boot('g3a-invledger');
const path = require('node:path');
(async () => {
  H.ins('parties', { code: 'CL-IL', type: 'عميل مباشر', name: 'عميل الفاتورة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: H.D.now() });
  H.ins('offers', { code: 'OF-IL', date: '2026-12-01', client: 'CL-IL', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'كاش', approval: 'معتمد', created_at: H.D.now() });
  H.ins('operations', { code: 'OP-IL', offer: 'OF-IL', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-IL', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: H.D.now(), approval: 'معتمد', pay_terms: 'كاش' });
  H.D.bump && H.D.bump();
  const IN = require(path.join(__dirname, '..', 'invoices'));
  const J = require(path.join(__dirname, '..', 'journal'));
  let err = null;
  try { IN.createFromOp({ opCode: 'OP-IL', dueDays: null, user: 'admin', notes: 'إثبات بند الدفتر' }); } catch (e) { err = e; }
  N.ok(!err, 'الفاتورة طلعت على سعر معتمد', err && err.message);
  const inv = H.D.db.prepare("SELECT * FROM invoices WHERE op_code='OP-IL'").get();
  N.ok(!!inv, 'صف الفاتورة موجود', !!inv);
  const jr = J.build({});
  const entries = Array.isArray(jr) ? jr : (jr && jr.entries) || [];
  const mine = entries.filter((e) => String(e.kind) === 'فاتورة عميل' && (String(e.operation || '') === 'OP-IL' || String(e.ref || '') === 'OP-IL'));
  N.ok(mine.length >= 1, 'فيه قيد «فاتورة عميل» للنقلة في الدفتر', { entries: entries.length, mine: mine.length });
  if (inv && mine.length) {
    const debit = mine.reduce((a, e) => a + (e.lines || []).reduce((x, l) => x + (+l.debit || 0), 0), 0);
    const credit = mine.reduce((a, e) => a + (e.lines || []).reduce((x, l) => x + (+l.credit || 0), 0), 0);
    N.ok(Math.abs(debit - Number(inv.total)) < 0.01, 'مدين القيد = إجمالي الفاتورة', { journal: debit, invoice: inv.total });
    N.ok(Math.abs(debit - credit) < 0.01, 'القيد متوازن (مدين = دائن)', { debit, credit });
    const blob = JSON.stringify(mine);
    N.ok(blob.includes(String(inv.invoice_no)), 'القيد مربوط برقم الفاتورة', inv.invoice_no);
    const vatLines = mine.flatMap((e) => e.lines || []).filter((l) => (+l.credit || 0) > 0 && Math.abs(+l.credit - Number(inv.vat_amount || 0)) < 0.01);
    N.ok(Number(inv.vat_amount || 0) === 0 || vatLines.length >= 1, 'الضريبة على القيد من أرقام الفاتورة', { vat: inv.vat_amount });
  }
  N.done();
})();
