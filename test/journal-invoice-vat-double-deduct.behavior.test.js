'use strict';
// ============================================================================
// test/journal-invoice-vat-double-deduct.behavior.test.js
// JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT — التصميم الحقيقي (SHORTAGE-CREDIT-NOTE):
//   الفاتورة بتفضل زي ما اتعملت (صافي + ضريبة)، والعجز بيطلع **إشعار دائن منفصل**
//   بقيده (مدين إيراد النقل + مدين الضريبة / دائن العميل). يعني:
//     ١) إيراد الفاتورة = صافيها قبل الضريبة، من غير خصم العجز
//     ٢) الضريبة مرة واحدة (مش متخصومة مرتين) والقيد متوازن
//     ٣) قيد الإشعار الدائن بالمبلغ الصح (عجز + ضريبته) ومتوازن
//     ٤) رصيد العميل النهائي = إجمالي الفاتورة − الإشعار
//   المثال: ١٠٬٠٠٠ + ١٤٪ = ١١٬٤٠٠ · عجز ٥٠٠ + ١٤٪ = ٥٧٠ ⇒ رصيد العميل ١٠٬٨٣٠
//   node test/journal-invoice-vat-double-deduct.behavior.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { passes++; console.log('✓ ' + l); } };
const same = (g, w, l) => ok(Math.abs(+g - +w) < 0.01, l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

const NET = 10000, VAT = 1400, TOTAL = 11400, CN_NET = 500, CN_VAT = 70, CN_TOTAL = 570, BAL = TOTAL - CN_TOTAL;

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE period_locks(id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT)');
db.exec('CREATE TABLE debt_plans(code TEXT PRIMARY KEY, party TEXT, total REAL, currency TEXT, start_date TEXT, contract_at TEXT, contract_ref TEXT, status TEXT)');
db.exec('CREATE TABLE debt_installments(id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT, seq INTEGER, due_date TEXT, amount REAL, paid_amount REAL, paid_at TEXT)');
db.exec('CREATE TABLE debt_invoices(id INTEGER PRIMARY KEY AUTOINCREMENT, contract_ref TEXT, plan TEXT, party TEXT, kind TEXT, total REAL, currency TEXT, issued_at TEXT, reason TEXT, status TEXT)');
db.exec('CREATE TABLE invoices(id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT, invoice_no TEXT, subtotal REAL, vat_amount REAL, total REAL, status TEXT)');
db.exec('CREATE TABLE credit_notes(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, party TEXT, currency TEXT, issue_date TEXT, subtotal REAL, vat_amount REAL, total REAL, status TEXT, op_code TEXT)');
db.exec('CREATE TABLE gl_entries(id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, ref TEXT, text TEXT, cur TEXT)');
db.exec('CREATE TABLE gl_lines(id INTEGER PRIMARY KEY AUTOINCREMENT, entry INTEGER, account TEXT, debit REAL, credit REAL)');

// فاتورة صادرة: ١٠٬٠٠٠ + ١٤٠٠ = ١١٬٤٠٠
db.prepare("INSERT INTO invoices(op_code,invoice_no,subtotal,vat_amount,total,status) VALUES('OP-1','INV-1',?,?,?,'صادرة')").run(NET, VAT, TOTAL);
// إشعار العجز (SHORTAGE-CREDIT-NOTE): ٥٠٠ + ٧٠ = ٥٧٠ مربوط بالفاتورة والنقلة
db.prepare("INSERT INTO credit_notes(code,party,currency,issue_date,subtotal,vat_amount,total,status,op_code) VALUES('CN-1','CL-1','جنيه','2026-12-25',?,?,?,'صادرة','OP-1')").run(CN_NET, CN_VAT, CN_TOTAL);

const op = { code: 'OP-1', _due: true, _fin: false, _pod: 0, status: 'جاري التنفيذ', c_cur: 'جنيه', s_cur: 'جنيه', client: 'CL-1', supplier: 'SP-1', client_price: NET, c_rate: 100, c_vat_amt: VAT, c_short: CN_NET, start_date: '2026-12-10', supplier_price: 8000, s_rate: 80 };
const R = { operations: [op], offers: [], custody: [], ledger: [], tax_payments: [], expenses: [], parties: [{ code: 'CL-1', name: 'عميل', type: 'عميل' }, { code: 'SP-1', name: 'مورد', type: 'مورد' }] };
stub('../db', { db, getSettings: () => ({}), getRow: () => null, noTest: () => '', now: () => '2026-12-25T09:00:00Z', audit: () => {}, bump: () => {}, hasTestCol: () => false });
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => String(c || 'جنيه'), N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100, blank: (v) => v == null || v === '',
  computeAll: () => ({ R, maps: { par: new Map([['CL-1', { name: 'عميل', type: 'عميل' }], ['SP-1', { name: 'مورد', type: 'مورد' }]]), ops: new Map([['OP-1', op]]) }, today: '2026-12-25' }),
  dropTest: (r) => r,
});
const J = require('../journal');
const all = J.build({});
const sum = (lines, side) => (lines || []).reduce((a, l) => a + (+l[side] || 0), 0);

// ---- ١ + ٢) قيد فاتورة العميل ----
const invE = all.find((e) => e.kind === J.KIND.cinv && e.operation === 'OP-1');
ok(!!invE, 'JOURNAL-VAT: قيد فاتورة العميل موجود للنقلة OP-1');
if (invE) {
  const rev = (invE.lines || []).filter((l) => /إيراد|أوامر شغل/.test(String(l.account)));
  const vatL = (invE.lines || []).filter((l) => /ضريبة/.test(String(l.account)));
  same(rev.reduce((a, l) => a + (+l.credit || 0) - (+l.debit || 0), 0), NET, 'JOURNAL-VAT: إيراد الفاتورة = صافيها قبل الضريبة من غير خصم العجز (١٠٬٠٠٠)');
  same(vatL.reduce((a, l) => a + (+l.credit || 0) - (+l.debit || 0), 0), VAT, 'JOURNAL-VAT: الضريبة في قيد الفاتورة مرة واحدة (١٬٤٠٠) — مش متخصومة مرتين');
  same(sum(invE.lines, 'debit'), sum(invE.lines, 'credit'), 'JOURNAL-VAT: قيد الفاتورة متوازن (مدين = دائن)');
}

// ---- ٣) قيد الإشعار الدائن ----
const cnE = all.find((e) => e.kind === J.KIND.cn && String(e.credit_note || '') === 'CN-1');
ok(!!cnE, 'SHORTAGE-CN: قيد الإشعار الدائن CN-1 موجود في الدفتر');
if (cnE) {
  const rev = (cnE.lines || []).filter((l) => /إيراد|أوامر شغل/.test(String(l.account)));
  const vatL = (cnE.lines || []).filter((l) => /ضريبة/.test(String(l.account)));
  const cust = (cnE.lines || []).filter((l) => /عميل|مدينون/.test(String(l.account)));
  same(rev.reduce((a, l) => a + (+l.debit || 0), 0), CN_NET, 'SHORTAGE-CN: مدين إيراد النقل بقيمة العجز (٥٠٠)');
  same(vatL.reduce((a, l) => a + (+l.debit || 0), 0), CN_VAT, 'SHORTAGE-CN: مدين الضريبة بنسبة الفاتورة (٧٠)');
  same(cust.reduce((a, l) => a + (+l.credit || 0), 0), CN_TOTAL, 'SHORTAGE-CN: دائن العميل بإجمالي الإشعار (٥٧٠)');
  same(sum(cnE.lines, 'debit'), sum(cnE.lines, 'credit'), 'SHORTAGE-CN: قيد الإشعار متوازن');
}

// ---- ٤) رصيد العميل النهائي ----
{
  const custLines = [];
  for (const e of all) for (const l of (e.lines || [])) if (/عميل|مدينون/.test(String(l.account))) custLines.push(l);
  const bal = custLines.reduce((a, l) => a + (+l.debit || 0) - (+l.credit || 0), 0);
  same(bal, BAL, 'SHORTAGE-CN: رصيد العميل = إجمالي الفاتورة − الإشعار (١٠٬٨٣٠)');
}

console.log('\n' + (fails ? 'FAILED: ' + fails + ' فشل · ' + passes + ' نجح' : 'PASSED: ' + passes + ' فحص'));
process.exit(fails ? 1 : 0);
