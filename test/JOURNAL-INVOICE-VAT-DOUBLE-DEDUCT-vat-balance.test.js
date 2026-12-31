'use strict';
// ============================================================================
// JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT-vat-balance — فحص التوازن على **كل** قيود دفتر اليومية (طلب main ٣١ ديسمبر ٢٠٢٦).
//   الحالة المرجعية: نقلة ١٠٠٠ + فاتورة subtotal ١٠٠٠ / vat ١٤٠ / total ١١٤٠ ⇒ مدين ١١٤٠ = دائن (١٠٠٠ + ١٤٠).
//   العيب القديم كان بيطرح الضريبة من الصافي تاني ⇒ دائن ٨٦٠ + ١٤٠ = ١٠٠٠ ⇒ فرق ١٤٠ في كل قيد.
//   العيب: لما النقلة ليها صف في جدول الفواتير (invoices)، قيد «فاتورة العميل» في دفتر اليومية
//   كان بيحسب الإيراد من `_iv.subtotal` **بعد خصم الضريبة تاني** (subtotal − vat − ded)،
//   فمجموع الدائن بيطلع أقل من المدين بمقدار الضريبة ⇒ القيد غير متوازن.
//   الإصلاح: الإيراد = إجمالي الفاتورة − الضريبة − الخصم، فيفضل المدين = الدائن،
//   والإيراد لسه = صافي الفاتورة قبل الضريبة ناقص خصم العجز.
//   node test/journal-invoice-vat-double-deduct.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { const L = 'JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT: ' + l; if (!c) { fails++; console.log('✗ ' + L + (x ? ' — ' + x : '')); } else console.log('✓ ' + L); };
const same = (g, w, l) => ok(Math.abs(+g - +w) < 0.01, l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE period_locks(id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT)');
db.exec('CREATE TABLE debt_plans(code TEXT PRIMARY KEY, party TEXT, total REAL, currency TEXT, start_date TEXT, contract_at TEXT, contract_ref TEXT, status TEXT)');
db.exec('CREATE TABLE debt_installments(id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT, seq INTEGER, due_date TEXT, amount REAL, paid_amount REAL, paid_at TEXT)');
db.exec('CREATE TABLE debt_invoices(id INTEGER PRIMARY KEY AUTOINCREMENT, contract_ref TEXT, plan TEXT, party TEXT, kind TEXT, total REAL, currency TEXT, issued_at TEXT, reason TEXT, status TEXT)');
db.exec('CREATE TABLE invoices(id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT, invoice_no TEXT, subtotal REAL, vat_amount REAL, total REAL, status TEXT)');
db.exec('CREATE TABLE credit_notes(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, party TEXT, currency TEXT, issue_date TEXT, subtotal REAL, vat_amount REAL, total REAL, op_code TEXT, status TEXT)');
db.exec('CREATE TABLE gl_entries(id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, ref TEXT, text TEXT, cur TEXT)');
db.exec('CREATE TABLE gl_lines(id INTEGER PRIMARY KEY AUTOINCREMENT, entry INTEGER, account TEXT, debit REAL, credit REAL)');
// فاتورة صادرة: صافي ١٠٠٠ + ضريبة ١٤٠ = ١١٤٠
db.prepare("INSERT INTO invoices(op_code,invoice_no,subtotal,vat_amount,total,status) VALUES('OP-1','INV-1',1000,140,1140,'صادرة')").run();

const ops = {
  'OP-1': { code: 'OP-1', _due: true, _fin: false, _pod: 0, status: 'جاري التنفيذ', c_cur: 'جنيه', s_cur: 'جنيه', client: 'CL-1', supplier: 'SP-1', client_price: 1000, c_rate: 100, c_vat_amt: 140, c_short: 0, start_date: '2026-12-10', supplier_price: 800, s_rate: 80 },
  'OP-2': { code: 'OP-2', _due: true, _fin: false, _pod: 0, status: 'جاري التنفيذ', c_cur: 'جنيه', s_cur: 'جنيه', client: 'CL-1', supplier: 'SP-1', client_price: 1000, c_rate: 100, c_vat_amt: 140, c_short: 50, start_date: '2026-12-11', supplier_price: 800, s_rate: 80 },
};
db.prepare("INSERT INTO invoices(op_code,invoice_no,subtotal,vat_amount,total,status) VALUES('OP-2','INV-2',1000,140,1140,'صادرة')").run();
const R = { operations: Object.values(ops), offers: [], custody: [], ledger: [], tax_payments: [], expenses: [], parties: [{ code: 'CL-1', name: 'عميل', type: 'عميل' }, { code: 'SP-1', name: 'مورد', type: 'مورد' }] };
stub('../db', { db, getSettings: () => ({}), getRow: () => null, noTest: () => '', now: () => '2026-12-25T09:00:00Z', audit: () => {}, bump: () => {}, hasTestCol: () => false });
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => String(c || 'جنيه'), N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100, blank: (v) => v == null || v === '',
  computeAll: () => ({ R, maps: { par: new Map([['CL-1', { name: 'عميل', type: 'عميل' }], ['SP-1', { name: 'مورد', type: 'مورد' }]]), ops: new Map(Object.entries(ops)) }, today: '2026-12-25' }),
  dropTest: (r) => r,
});
const J = require('../journal');

// ===== ١) التوازن على كل القيود: مدين = دائن في كل قيد، من غير استثناء =====
const all = J.build({});
ok(all.length > 0, 'فيه قيود اتبنت (مش رد فاضي)', String(all.length));
let unbalanced = [];
for (const e of all) {
  const d = (e.lines || []).reduce((a, l) => a + (+l.debit || 0), 0);
  const c = (e.lines || []).reduce((a, l) => a + (+l.credit || 0), 0);
  if (Math.abs(d - c) > 0.01) unbalanced.push({ ref: e.ref, kind: e.kind, d, c, diff: Math.round((d - c) * 100) / 100 });
}
ok(unbalanced.length === 0, 'كل قيود اليومية متوازنة (مدين = دائن)', JSON.stringify(unbalanced.slice(0, 5)));

// ===== ٢) الحالة المرجعية بالحرف: ١٠٠٠ + ١٤٠ = ١١٤٠ =====
const inv = (code) => all.filter((e) => e.kind === J.KIND.cinv && e.operation === code && String(e.text || '').indexOf('فاتورة العميل') >= 0);
for (const code of ['OP-1', 'OP-2']) {
  const e = inv(code)[0];
  ok(!!e, 'قيد فاتورة العميل موجود للنقلة ' + code);
  if (!e) continue;
  const d = e.lines.reduce((a, l) => a + (+l.debit || 0), 0);
  const c = e.lines.reduce((a, l) => a + (+l.credit || 0), 0);
  same(d, 1140, 'مدين قيد الفاتورة ١١٤٠ (' + code + ')');
  same(c, 1140, 'دائن قيد الفاتورة ١١٤٠ — الضريبة مرة واحدة (' + code + ')');
  const revLine = e.lines.find((l) => String(l.account).indexOf('أوامر شغل') >= 0 || String(l.account).indexOf('إيراد') >= 0);
  const rev = revLine ? (+revLine.credit || 0) : 0;
  same(rev, 1000, 'الإيراد ١٠٠٠ (subtotal قبل الضريبة) مش ٨٦٠ (' + code + ')');
  ok(Math.abs(rev - 860) > 0.01, 'الإيراد مش متخصوم منه الضريبة تاني (مش ٨٦٠) (' + code + ')', String(rev));
}

// ===== ٣) فحص إجمالي: مجموع مدين كل القيود = مجموع دائنها =====
const T = all.reduce((a, e) => { a.d += (e.lines || []).reduce((x, l) => x + (+l.debit || 0), 0); a.c += (e.lines || []).reduce((x, l) => x + (+l.credit || 0), 0); return a; }, { d: 0, c: 0 });
ok(Math.abs(T.d - T.c) < 0.01, 'الدفتر كله متوازن — مدين ' + Math.round(T.d) + ' = دائن ' + Math.round(T.c), JSON.stringify(T));

console.log('\n' + (fails ? '✗ فشل ' + fails : 'JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT-vat-balance: كل الفحوص نجحت (' + all.length + ' قيد)'));
process.exit(fails ? 1 : 0);
