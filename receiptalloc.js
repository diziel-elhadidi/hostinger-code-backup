'use strict';
// ============================================================================
// receiptalloc.js — تخصيص إيصال الدفع المعتمد على مستحقات العميل (U-088 · ٢ يناير ٢٠٢٧)
// ----------------------------------------------------------------------------
// القاعدة (أمر main ٢ يناير ٢٠٢٧): الإيصال **المعتمد** هو اللي بيوزّع · أقدم فاتورة أولًا ·
//   مجموع التوزيع = مبلغ الإيصال بالحرف · الباقي «دفعة مقدمة» على العميل (مش بيتوزّع بالغلط) ·
//   الإلغاء بيرجّع التوزيع كامل.
// مفيش أي رقم بيتحسب هنا: التوزيع نقل مبلغ الإيصال لصفوف invoice_payments بس.
// ============================================================================
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function D() { return require('./db'); }
let _ready = false;
function ensure() {
  if (_ready) return;
  const d = D();
  // عمودان للإيصال والإلغاء — بيتضافوا مرة واحدة (ALTER آمن لو موجودين)
  for (const sql of [
    'ALTER TABLE invoice_payments ADD COLUMN receipt_no TEXT',
    'ALTER TABLE invoice_payments ADD COLUMN voided_at TEXT',
  ]) { try { d.db.exec(sql); } catch (e) { /* موجود */ } }
  try { d.db.exec('CREATE INDEX IF NOT EXISTS ix_invpay_receipt ON invoice_payments(receipt_no)'); } catch (e) { }
  _ready = true;
}
// المستحق المفتوح لكل فاتورة = الإجمالي − المدفوع غير الملغي
function openInvoices(clientId) {
  const d = D();
  let rows = [];
  try {
    rows = d.db.prepare("SELECT invoice_no, party_code, issue_date, total, currency, COALESCE(status,'') AS status FROM invoices WHERE party_code=?").all(String(clientId || ''));
  } catch (e) { return []; }
  const paidOf = (no) => {
    try { return r2(d.db.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM invoice_payments WHERE invoice_no=? AND voided_at IS NULL').get(String(no)).s); } catch (e) { return 0; }
  };
  const VOID = ['ملغاة', 'ملغي', 'ملغى', 'void', 'canceled', 'cancelled'];
  return rows
    .filter((r) => VOID.indexOf(String(r.status || '').trim()) < 0)
    .map((r) => ({ invoice_no: r.invoice_no, issue_date: String(r.issue_date || ''), currency: r.currency || null, due: r2(r2(r.total) - paidOf(r.invoice_no)) }))
    .filter((r) => r.due > 0.009)
    .sort((a, b) => String(a.issue_date).localeCompare(String(b.issue_date)) || String(a.invoice_no).localeCompare(String(b.invoice_no)));
}
// التوزيع — بيتنادى جوه معاملة الاعتماد
function allocate(receipt) {
  ensure();
  const d = D();
  const no = String((receipt && receipt.receipt_no) || '').trim();
  const client = String((receipt && receipt.client_id) || '').trim();
  let left = r2(receipt && receipt.amount);
  if (!no || !client || !(left > 0)) return { allocated: 0, prepaid: left > 0 ? left : 0, rows: [] };
  // idempotent: لو الإيصال اتوزّع قبل كده، منعملش تاني
  try { const c = d.db.prepare('SELECT COUNT(*) AS n FROM invoice_payments WHERE receipt_no=? AND voided_at IS NULL').get(no); if (c && Number(c.n) > 0) return { allocated: 0, prepaid: 0, rows: [], already: true }; } catch (e) { }
  const rows = [];
  for (const inv of openInvoices(client)) {
    if (!(left > 0.009)) break;
    const take = r2(Math.min(left, inv.due));
    if (!(take > 0)) continue;
    d.db.prepare('INSERT INTO invoice_payments(invoice_no, at, amount, currency, method, reference, note, received_by, receipt_no) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(inv.invoice_no, String(receipt.received_at || d.now()), take, inv.currency || 'جنيه', receipt.method || null, no, 'تخصيص إيصال دفع ' + no, receipt.created_by || null, no);
    rows.push({ invoice_no: inv.invoice_no, amount: take });
    left = r2(left - take);
  }
  return { allocated: r2(rows.reduce((s, r) => s + r.amount, 0)), prepaid: left > 0 ? left : 0, rows };
}
// الإلغاء — بيرجّع التوزيع كامل
function unallocate(receiptNo) {
  ensure();
  const d = D();
  const no = String(receiptNo || '').trim();
  if (!no) return { reversed: 0 };
  let n = 0;
  try {
    const rows = d.db.prepare('SELECT id, amount FROM invoice_payments WHERE receipt_no=? AND voided_at IS NULL').all(no);
    for (const r of rows) { d.db.prepare('UPDATE invoice_payments SET voided_at=? WHERE id=?').run(d.now(), r.id); n = r2(n + r2(r.amount)); }
  } catch (e) { }
  return { reversed: n };
}
module.exports = { ensure, allocate, unallocate, openInvoices };
