'use strict';
// scripts/reconcile-overdue.js — مقارنة «المتأخر» بين compute (دفتر + نقلات) و collect (فواتير بس)
// قرار main ٢٨ ديسمبر ٢٠٢٦ ٦:٢٨م: قايمة بكل عميل الاتنين مختلفين فيه، والفرق، والسبب — أو صفر فرق.
//   node scripts/reconcile-overdue.js            (كل العملاء)
//   node scripts/reconcile-overdue.js CL-CODE    (عميل واحد)
const path = require('path');
const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'db'));
const K = require(path.join(ROOT, 'compute'));
const COL = require(path.join(ROOT, 'collect'));
try { if (COL.setDb) COL.setDb(D); } catch (e) { }

const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const N = (x) => (x == null || x === '' || isNaN(+x)) ? 0 : +x;
const today = String(D.now() || new Date().toISOString()).slice(0, 10);

function clientCodes(only) {
  if (only) return [String(only)];
  const A = K.computeAll();
  const codes = new Set((A.R.parties || []).filter((p) => String(p.type || '').startsWith('عميل')).map((p) => p.code));
  try { for (const r of D.db.prepare("SELECT code FROM parties WHERE COALESCE(type,'') LIKE 'عميل%'").all()) codes.add(r.code); } catch (e) { }
  return [...codes].sort();
}

// سبب الفرق: بنشوف كل مكوّن على حدة
function reasonsFor(code, compOver, colOver) {
  const why = [];
  // (١) نقلات مستحقة (اتعتمدت) من غير صف فاتورة — compute بيحسبها، collect لأ
  let tripsNoInv = 0, tripsNoInvAmt = 0;
  try {
    const rows = D.db.prepare(`SELECT o.code, o.start_date, o.c_cur, i.invoice_no FROM operations o
      LEFT JOIN offers f ON f.code=o.offer
      LEFT JOIN invoices i ON i.op_code=o.code
      WHERE UPPER(COALESCE(f.client,''))=UPPER(?) AND i.invoice_no IS NULL`).all(code);
    for (const r of rows) {
      // المبلغ من compute نفسه لو النقلة موجودة في الحساب
      const A = K.computeAll();
      const o = (A.R.operations || []).find((x) => x.code === r.code);
      const amt = o ? r2(N(o.cinv) || N(o.client_price)) : 0;
      if (amt > 0) { tripsNoInv++; tripsNoInvAmt = r2(tripsNoInvAmt + amt); }
    }
  } catch (e) { }
  if (tripsNoInv) why.push(tripsNoInv + ' نقلة من غير صف فاتورة (' + tripsNoInvAmt + ')');
  // (٢) فواتير في الجدول مش داخلة الدفتر
  let invNotLedger = 0, invNotLedgerAmt = 0;
  try {
    const invs = D.db.prepare("SELECT invoice_no, total, due_date FROM invoices WHERE UPPER(COALESCE(party_code,''))=UPPER(?) AND COALESCE(status,'') NOT IN ('ملغاة','محذوفة')").all(code);
    for (const i of invs) {
      const inLg = D.db.prepare("SELECT 1 AS x FROM ledger WHERE doc_no=?").get(i.invoice_no);
      if (!inLg && i.due_date && String(i.due_date).slice(0, 10) < today) { invNotLedger++; invNotLedgerAmt = r2(invNotLedgerAmt + N(i.total)); }
    }
  } catch (e) { }
  if (invNotLedger) why.push(invNotLedger + ' فاتورة متأخرة مش في الدفتر (' + invNotLedgerAmt + ')');
  // (٣) فرق غير مفسّر
  const unexplained = r2(compOver - colOver - tripsNoInvAmt + invNotLedgerAmt);
  if (Math.abs(unexplained) > 0.005) why.push('غير مفسّر ' + unexplained);
  return why.length ? why : ['—'];
}

function main() {
  const only = process.argv[2] || null;
  const out = [];
  for (const code of clientCodes(only)) {
    let compOver = 0;
    try { const A = K.computeAll(); const p = (A.R.parties || []).find((x) => x.code === code); compOver = p ? r2(p.overdue) : 0; } catch (e) { }
    let colOver = 0;
    try { const st = COL.status ? COL.status(code) : null; colOver = st ? r2(st.overdue) : 0; } catch (e) { }
    const diff = r2(compOver - colOver);
    if (Math.abs(diff) <= 0.005) continue;
    out.push({ client: code, compute: compOver, collect: colOver, diff, why: reasonsFor(code, compOver, colOver) });
  }
  if (!out.length) { console.log('صفر فرق على كل العملاء (' + clientCodes(only).length + ' عميل).'); return; }
  console.log('عميل | compute | collect | الفرق | السبب');
  for (const r of out) console.log(r.client + ' | ' + r.compute + ' | ' + r.collect + ' | ' + r.diff + ' | ' + r.why.join(' · '));
  console.log('\n' + out.length + ' عميل فيهم فرق.');
}
main();
