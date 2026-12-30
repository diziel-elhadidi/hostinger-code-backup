'use strict';
// ============================================================================
// test/uj-install-ledger.test.js — UJ-INSTALL-LEDGER
//   قيود الأقساط في دفتر اليومية حسب إعداد install_ledger_mode:
//     off (الافتراضي) · on_pay · invoice_on_contract · on_due_and_pay
//   الدليل: الكود القديم (release 5cb92cf480) ماعندهوش installmentEntries أصلاً،
//   والدفتر بالإعداد on_pay بيضم قيود الأقساط ويفضل متوازن.
//   node test/uj-install-ledger.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE period_locks(id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT)');
db.exec('CREATE TABLE debt_plans(code TEXT PRIMARY KEY, party TEXT, total REAL, currency TEXT, start_date TEXT, contract_at TEXT, contract_ref TEXT, status TEXT, is_test INTEGER NOT NULL DEFAULT 0)');
db.exec('CREATE TABLE debt_installments(id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT, seq INTEGER, due_date TEXT, amount REAL, paid_amount REAL, paid_at TEXT, is_test INTEGER NOT NULL DEFAULT 0)');
db.exec("CREATE TABLE debt_invoices(id INTEGER PRIMARY KEY AUTOINCREMENT, contract_ref TEXT, plan TEXT, party TEXT, provider TEXT, kind TEXT, total REAL, currency TEXT, status TEXT, issued_at TEXT, reason TEXT, created_by TEXT, created_at TEXT, is_test INTEGER NOT NULL DEFAULT 0)");
let MODE = 'off';
const D = { db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getSettings: () => ({ install_ledger_mode: MODE }), getRow: () => null,
  // FND-02: مفاتيح فلتر بيانات الاختبار زي db.js بالحرف
  TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0", isTestEnv: () => false, testFilterOn: () => true, hasTestCol: () => true };
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);

const op1 = { code: 'OP-1', _due: true, c_rate: 10, c_cur: 'جنيه', client: 'CL-1', client_price: 1000, c_short: 0, c_vat_amt: 0, start_date: '2026-12-10', _pod: 0, _fin: false, from_place: 'الإسكندرية', to_place: 'القاهرة', supplier: 'SP-1', s_rate: 9 };
const R = { operations: [op1], offers: [], custody: [], ledger: [{ type: 'تحصيل من عميل', date: '2026-12-15', code: 'REC-1', party: 'CL-1', total: 400, method: 'نقدية', cur: 'جنيه' }], tax_payments: [], expenses: [], parties: [{ code: 'CL-1', name: 'شركة النور', type: 'عميل' }] };
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => c || 'جنيه',
  N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100,
  blank: (v) => v == null || v === '',
  computeAll: () => ({ R, maps: { par: new Map([['CL-1', { name: 'شركة النور' }], ['SP-1', { name: 'مورد' }]]), ops: new Map([['OP-1', op1]]) }, today: '2026-12-22' }),
  dropTest: (r) => r,
});

let J;
try { J = require(process.env.JOURNAL_JS || '../journal'); } catch (e) { console.log('✗ تحميل journal فشل: ' + e.message); process.exit(1); }

ok(typeof J.installmentEntries === 'function', '٠) installmentEntries موجودة (على الكود القديم مش موجودة)');
if (typeof J.installmentEntries !== 'function') { console.log('\nFAILED: ' + fails); process.exit(1); }

const plans = [{
  code: 'INS-0001', party: 'CL-1', total: 1000, currency: 'جنيه', contract_at: '2026-12-05T10:00:00Z',
  installments: [
    { seq: 1, due_date: '2026-11-01', amount: 333.33, paid_amount: 333.33, paid_at: '2026-11-02T10:00:00Z' },
    { seq: 2, due_date: '2026-12-01', amount: 333.33, paid_amount: 300, paid_at: '2026-12-03T10:00:00Z' },
    { seq: 3, due_date: '2027-01-01', amount: 333.34, paid_amount: 0, paid_at: null },
  ],
}];
const pname = (c) => (c === 'CL-1' ? 'شركة النور' : String(c));
const tot = (es, side) => Math.round(es.reduce((a, e) => a + e.lines.reduce((s2, l) => s2 + l[side], 0), 0) * 100) / 100;
const debits = (es) => tot(es, 'debit'), credits = (es) => tot(es, 'credit');
const balanced = (es) => Math.abs(debits(es) - credits(es)) < 0.01;

// ١) off
ok(J.installmentEntries(plans, 'off', { pname }).length === 0, '١) off: مفيش أي قيد (السلوك القديم)');

// ٢) on_pay
{ const es = J.installmentEntries(plans, 'on_pay', { pname });
  ok(es.length === 2, '٢) on_pay: قيد لكل سداد بس', String(es.length));
  ok(debits(es) === 633.33 && credits(es) === 633.33, '٢) on_pay: مدين = دائن = المدفوع', JSON.stringify({ d: debits(es), c: credits(es) }));
  ok(es.every((e) => e.kind === J.KIND.inst_pay), '٢) on_pay: كلها نوع «سداد قسط»');
  ok(es[0].lines.some((l) => l.account.indexOf('النقدية') === 0 && l.debit === 333.33) && es[0].lines.some((l) => l.account.indexOf('العملاء') === 0 && l.credit === 333.33), '٢) on_pay: نقدية مدين / عميل دائن', JSON.stringify(es[0].lines)); }

// ٣) invoice_on_contract — الفاتورة بتيجي من جدول debt_invoices بمفتاح contract_ref (قرار محمد ٢٢ ديسمبر)
const INVS = [{ plan: 'INS-0001', contract_ref: 'CTR-0001', party: 'CL-1', kind: 'فاتورة', total: 1000, issued_at: '2026-12-05T10:00:00Z' }];
{ const es = J.installmentEntries(plans, 'invoice_on_contract', { pname, invoices: INVS });
  const inv = es.filter((e) => e.kind === J.KIND.inst_inv);
  ok(inv.length === 1 && inv[0].date === '2026-12-05' && inv[0].ref === 'CTR-0001', '٣) فاتورة الأقساط بتاريخ التعاقد بمفتاح العقد', inv.length ? inv[0].date + ' / ' + inv[0].ref : '-');
  ok(J.installmentEntries(plans, 'invoice_on_contract', { pname }).filter((e) => e.kind === J.KIND.inst_inv).length === 0, '٣) مفيش فاتورة من غير سجل فاتورة (مفيش توليد صامت من الخطة)');
  const cn = J.installmentEntries(plans, 'invoice_on_contract', { pname, invoices: INVS.concat([{ plan: 'INS-0001', contract_ref: 'CTR-0001', kind: 'إشعار دائن', total: 250, issued_at: '2026-12-20T10:00:00Z' }]) });
  const note = cn.filter((e) => e.kind === J.KIND.inst_cn);
  ok(note.length === 1 && note[0].lines.some((l) => l.debit === 250) && note[0].lines.some((l) => l.credit === 250), '٣) الإشعار الدائن قيد مستقل (إيراد مدين / عميل دائن)', JSON.stringify(note[0] && note[0].lines));
  ok(inv[0].lines.some((l) => l.account.indexOf('العملاء') === 0 && l.debit === 1000) && inv[0].lines.some((l) => l.account === J.ACC.rev && l.credit === 1000), '٣) عميل مدين / إيراد دائن بالإجمالي', JSON.stringify(inv[0].lines));
  ok(es.filter((e) => e.kind === J.KIND.inst_pay).length === 2, '٣) سداد لكل دفعة', String(es.filter((e) => e.kind === J.KIND.inst_pay).length));
  ok(balanced(es), '٣) الدفتر متوازن', JSON.stringify({ d: debits(es), c: credits(es) })); }

// ٤) on_due_and_pay
{ const es = J.installmentEntries(plans, 'on_due_and_pay', { pname });
  const due = es.filter((e) => e.kind === J.KIND.inst_due);
  ok(due.length === 3, '٤) قيد استحقاق لكل قسط', String(due.length));
  ok(debits(due) === 1000, '٤) مجموع الاستحقاق = إجمالي الخطة', String(debits(due)));
  ok(es.filter((e) => e.kind === J.KIND.inst_pay).length === 2, '٤) سداد لكل دفعة', String(es.filter((e) => e.kind === J.KIND.inst_pay).length));
  ok(balanced(es), '٤) الدفتر متوازن', JSON.stringify({ d: debits(es), c: credits(es) })); }

// ٥) شهر مقفول مابيترحلش
{ db.prepare("INSERT INTO period_locks(month) VALUES('2026-12')").run();
  const es = J.installmentEntries(plans, 'on_pay', { pname });
  ok(es.length === 1 && es[0].date.slice(0, 7) === '2026-11', '٥) قيد ديسمبر (شهر مقفول) اتمنع', JSON.stringify(es.map((e) => e.date)));
  db.prepare('DELETE FROM period_locks').run(); }

// ٦) الدفتر الكامل بالإعداد on_pay
{ db.prepare("INSERT INTO debt_plans(code,party,total,currency,start_date,contract_at,status) VALUES('INS-0001','CL-1',1000,'جنيه','2026-11-01','2026-12-05','سارية')").run();
  for (const r of plans[0].installments) db.prepare('INSERT INTO debt_installments(plan,seq,due_date,amount,paid_amount,paid_at) VALUES(?,?,?,?,?,?)').run('INS-0001', r.seq, r.due_date, r.amount, r.paid_amount, r.paid_at);
  MODE = 'on_pay';
  const all = J.build({});
  ok(all.filter((e) => e.kind === J.KIND.inst_pay).length === 2, '٦) الدفتر بيضم قيود الأقساط لما الإعداد on_pay', String(all.filter((e) => e.kind === J.KIND.inst_pay).length));
  ok(balanced(all), '٦) الدفتر الكامل متوازن', JSON.stringify({ d: debits(all), c: credits(all) }));
  ok(all.filter((e) => e.kind === J.KIND.cinv).length === 1, '٦) قيود النقلات زي ما هي (مفيش مساس)', String(all.filter((e) => e.kind === J.KIND.cinv).length));
  MODE = 'off';
  ok(J.build({}).every((e) => [J.KIND.inst_pay, J.KIND.inst_inv, J.KIND.inst_due].indexOf(e.kind) < 0), '٦) رجوع off = مفيش قيود أقساط خالص');
  const src = fs.readFileSync(process.env.JOURNAL_JS || path.join(__dirname, '..', 'journal.js'), 'utf8');
  ok(/install_ledger_mode/.test(src), '٦) القيود مربوطة بإعداد install_ledger_mode'); }

// ٧) مصدر واحد للوضع: القيود بتقرا من installmode.plan() لو الموديول موجود، وإلا من settings بنفس الافتراضي
{ const src = fs.readFileSync(process.env.JOURNAL_JS || path.join(__dirname, '..', 'journal.js'), 'utf8');
  ok(/require\('\.\/installmode'\)/.test(src) && /IM\.plan\(\)/.test(src), '٧) journal بيقرا الوضع من installmode.plan()');
  ok(/INSTALL_DEFAULT = 'invoice_on_contract'/.test(src), '٧) الافتراضي واحد في المكانين: invoice_on_contract');
  MODE = 'off';
  ok(J.installModeOf() === 'off', '٧) من غير installmode بيرجع لإعداد settings');
  MODE = 'on_pay';
  ok(J.installModeOf() === 'on_pay', '٧) وبيتّبع الإعداد لو مفيش installmode');
  MODE = 'وضع-مش-معروف';
  ok(J.installModeOf() === 'invoice_on_contract', '٧) أي قيمة غريبة بترجع للافتراضي مش بتوقف الدفتر');
  MODE = 'off'; }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
