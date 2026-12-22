'use strict';
// ============================================================================
// test/uj-ledger-tb.test.js — UJ-LEDGER-TB
//   ميزان المراجعة: GET /api/ledger/trial-balance?from=&to=
//   كل حساب ومدينه ودائنه ورصيده، وإجمالي المدين = إجمالي الدائن، والفرق بيرجع مكشوف.
//   الدليل: على release 5cb92cf480 مفيش trialBalance ولا الراوت.
//   node test/uj-ledger-tb.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE period_locks(id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT)');
db.exec('CREATE TABLE installment_plans(code TEXT PRIMARY KEY, party TEXT, total REAL, currency TEXT, start_date TEXT, contract_at TEXT, status TEXT)');
db.exec('CREATE TABLE installments(id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT, seq INTEGER, due_date TEXT, amount REAL, paid_amount REAL, paid_at TEXT)');
let MODE = 'on_pay';
const D = { db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getSettings: () => ({ install_ledger_mode: MODE }), getRow: () => null };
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
ok(typeof J.trialBalance === 'function', '٠) trialBalance موجودة (على الكود القديم مش موجودة)');
if (typeof J.trialBalance !== 'function') { console.log('\nFAILED: ' + fails); process.exit(1); }

// قسط مدفوع في الدفتر (عشان الميزان يبقى فيه قيود أقساط كمان)
db.prepare("INSERT INTO installment_plans(code,party,total,currency,start_date,contract_at,status) VALUES('INS-0001','CL-1',1000,'جنيه','2026-11-01','2026-12-05','سارية')").run();
db.prepare('INSERT INTO installments(plan,seq,due_date,amount,paid_amount,paid_at) VALUES(?,?,?,?,?,?)').run('INS-0001', 1, '2026-12-01', 333.33, 333.33, '2026-12-03T10:00:00Z');

const url = new URL('http://x/api/ledger/trial-balance?from=2026-01-01&to=2026-12-31');
const tb = J.trialBalance(url, {});

ok(Array.isArray(tb.rows) && tb.rows.length > 0, '١) بيرجع صفوف حسابات', String(tb.rows.length));
ok(tb.total_debit > 0 && Math.abs(tb.total_debit - tb.total_credit) < 0.01, '١) إجمالي المدين = إجمالي الدائن', JSON.stringify({ d: tb.total_debit, c: tb.total_credit }));
ok(tb.balanced === true && Math.abs(tb.diff) < 0.01, '١) balanced=true والفرق = 0', JSON.stringify({ diff: tb.diff }));
ok('diff' in tb, '١) الفرق بيرجع مكشوف مش مخبي');
ok(tb.rows.every((r) => typeof r.account === 'string' && typeof r.debit === 'number' && typeof r.credit === 'number' && typeof r.balance === 'number'), '١) كل صف فيه حساب/مدين/دائن/رصيد');
ok(tb.rows.some((r) => String(r.account).indexOf('النقدية') === 0), '١) حساب النقدية موجود (فيه قسط مدفوع)');
ok(tb.rows.some((r) => String(r.account).indexOf('العملاء') === 0), '١) حساب العملاء موجود');

// ٢) كل صف رصيده = مدين - دائن، ومجموع الأرصدة = 0 على دفتر متوازن
{ const s = Math.round(tb.rows.reduce((a, r) => a + r.balance, 0) * 100) / 100;
  ok(s === 0, '٢) مجموع الأرصدة = صفر (مدين = دائن)', String(s));
  ok(tb.rows.every((r) => Math.abs(r.balance - (r.debit - r.credit)) < 0.01), '٢) رصيد كل حساب = مدين - دائن'); }

// ٣) الفلتر الزمني شغال: فترة مفيش فيها حركة = ميزان فاضي متوازن
{ const empty = J.trialBalance(new URL('http://x/api/ledger/trial-balance?from=2020-01-01&to=2020-01-31'), {});
  ok(empty.rows.length === 0 && empty.balanced === true, '٣) فترة فاضية = ميزان فاضي متوازن', JSON.stringify({ n: empty.rows.length, bal: empty.balanced })); }

// ٤) الراوت موجود ومحمي بالصلاحيات
{ const src = fs.readFileSync(process.env.JOURNAL_JS || path.join(__dirname, '..', 'journal.js'), 'utf8');
  ok(/p\[0\] === 'ledger' && p\[1\] === 'trial-balance'/.test(src), '٤) راوت GET /api/ledger/trial-balance موجود');
  ok(/trial-balance[\s\S]{0,300}FINANCE/.test(src), '٤) الراوت محمي بصلاحيات الحسابات');
  ok(/module\.exports = \{[^}]*trialBalance/.test(src), '٤) trialBalance مُصدَّرة'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
