'use strict';
// ============================================================================
// test/uj-exp-03-1-expense-operation.test.js — UJ-EXP-03-1 (ربط المصروف بالنقلة)
//   المطلوب: المصروف يتسجل بكود النقلة، ويظهر في حساب النقلة.
//   الموجود على release: الحقل في meta (شاشة المصروفات) + كشف مصاريف النقلة (roadexp.tripExpenses).
//   الناقص (الفشل اللي التيست ده بيثبته): قيد المصروف المعتمد في دفتر اليومية كان بيتسجّل
//   من غير كود النقلة، فحساب النقلة في الدفتر والفلتر بكود النقلة مايشوفوهوش.
//   الدليل قبل الإصلاح: journal.js (قيد «مصروف عام») — add(...) من غير extra.operation.
//   node test/uj-exp-03-1-expense-operation.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

// ---------- قاعدة في الذاكرة: المصروفات + النقلات + جداول الدفتر اللي بيقراها ----------
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE period_locks(id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT)');
db.exec('CREATE TABLE debt_plans(code TEXT PRIMARY KEY, party TEXT, total REAL, currency TEXT, start_date TEXT, contract_at TEXT, status TEXT)');
db.exec('CREATE TABLE debt_installments(id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT, seq INTEGER, due_date TEXT, amount REAL, paid_amount REAL, paid_at TEXT)');
db.exec('CREATE TABLE expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, category TEXT, amount REAL, method TEXT, payee TEXT, details TEXT, status TEXT, "operation" TEXT, bearer TEXT, requested_by TEXT, ref_no TEXT, truck TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT)');
db.exec('CREATE TABLE operations(code TEXT PRIMARY KEY, offer TEXT, truck TEXT, client TEXT, supplier TEXT, from_place TEXT, to_place TEXT)');
db.exec('CREATE TABLE request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, bearer TEXT, amount REAL)');
db.exec('CREATE TABLE expense_transfers(id INTEGER PRIMARY KEY AUTOINCREMENT, expense TEXT, status TEXT)');

const D = {
  db, now: () => '2026-12-25T09:00:00.000Z', audit: () => {}, bump: () => {},
  getSettings: () => ({ install_ledger_mode: 'on_pay' }), getRow: () => null, noTest: () => '',
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);

// نقلة واحدة بسعرين معروفين (عشان حسابها يبقى كامل)، من غير مصاريف في operations نفسها
const op1 = { code: 'OP-1', _due: true, _fin: true, _pod: 1, status: 'منفذة', c_rate: 10, c_cur: 'جنيه', client: 'CL-1', client_price: 1000, c_short: 0, c_vat_amt: 0, start_date: '2026-12-10', delivery_date: '2026-12-12', from_place: 'الإسكندرية', to_place: 'القاهرة', supplier: 'SP-1', s_rate: 9, supplier_price: 900 };
const R = {
  operations: [op1], offers: [], custody: [], tax_payments: [], parties: [{ code: 'CL-1', name: 'شركة النور', type: 'عميل' }, { code: 'SP-1', name: 'مورد', type: 'مورد' }],
  ledger: [],
  expenses: [
    { code: 'EXP-1', date: '2026-12-11', category: 'بوابات', amount: 250, method: 'نقدية', payee: 'بوابة الإسكندرية', status: 'معتمد', operation: 'OP-1', bearer: 'على الشركة', ref_no: 'RCPT-9' },
    { code: 'EXP-2', date: '2026-12-12', category: 'نثريات', amount: 40, method: 'نقدية', status: 'معتمد', operation: null, bearer: 'على الشركة' },
    { code: 'EXP-3', date: '2026-12-13', category: 'بوابات', amount: 70, method: 'نقدية', status: 'بانتظار الاعتماد', operation: 'OP-1', bearer: 'على الشركة' },
  ],
};
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => c || 'جنيه',
  N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100,
  blank: (v) => v == null || v === '',
  computeAll: () => ({ R, maps: { par: new Map([['CL-1', { name: 'شركة النور', type: 'عميل' }], ['SP-1', { name: 'مورد', type: 'مورد' }]]), ops: new Map([['OP-1', op1]]) }, today: '2026-12-25' }),
  dropTest: (r) => r,
});

// ---------- ١) الشاشة: الحقل موجود في meta، فالفورم بيكتبه ----------
const M = require('../meta');
const exf = (M.entities.expenses.fields || []).find((f) => f.k === 'operation');
ok(!!exf, '١) شاشة المصروفات فيها حقل «النقلة المرتبطة» (meta.entities.expenses.fields)');
ok(!!exf && exf.t === 'ref' && exf.ref === 'operations', '٢) الحقل مرجع على النقلات (ref: operations) — بيتحفظ ككود النقلة');
ok(!!exf && !exf.noform && !exf.computed && !exf.auto, '٣) الحقل مش مخفي ولا محسوب — بيتعرض في الفورم');

// ---------- ٢) الدفتر: القيد لازم يحمل كود النقلة ----------
const J = require('../journal');
const all = J.build({});
const expEntries = all.filter((e) => e.kind === J.KIND.exp);
const e1 = expEntries.find((e) => e.ref === 'EXP-1'), e2 = expEntries.find((e) => e.ref === 'EXP-2'), e3 = expEntries.find((e) => e.ref === 'EXP-3');

ok(!!e1, '٤) المصروف المعتمد المرتبط بنقلة دخل دفتر اليومية');
ok(!!e1 && e1.operation === 'OP-1', '٥) قيد المصروف شايل كود النقلة (operation = OP-1) — ده اللي كان ناقص', e1 ? 'operation=' + JSON.stringify(e1.operation) : '');
ok(!!e2 && !e2.operation, '٦) مصروف مش مرتبط بنقلة بيفضل من غير كود (مفيش اختراع ربط)');
ok(!e3, '٧) المصروف اللي بانتظار الاعتماد مابيدخلش الدفتر (صفر صرف تلقائي)');

// ---------- ٣) الأرقام ما اتغيّرتش: نفس المجاميع ونفس التوازن ----------
const expDebit = expEntries.reduce((s, e) => s + e.lines.filter((l) => String(l.account).indexOf('مصروفات') === 0).reduce((a, l) => a + l.debit, 0), 0);
ok(Math.abs(expDebit - 290) < 0.01, '٨) إجمالي المصروفات في الدفتر زي ما هو (٢٥٠ + ٤٠ = ٢٩٠) — الإصلاح علاقة بس، مش مبلغ', 'طلع ' + expDebit);
const tot = all.reduce((s, e) => s + e.lines.reduce((a, l) => a + l.debit - l.credit, 0), 0);
ok(Math.abs(tot) < 0.01, '٩) الدفتر متوازن بعد الإصلاح (مدين = دائن)', 'الفرق ' + tot);

// ---------- ٤) فلتر الدفتر بكود النقلة بيلاقي المصروف ----------
const lst = J.list(new URL('http://x/api/journal?q=OP-1&limit=500'), {});
const found = (lst.entries || []).filter((e) => e.ref === 'EXP-1');
ok(found.length === 1, '١٠) البحث في الدفتر بكود النقلة بيرجّع مصروفها (كان مش بيرجّعه قبل الإصلاح)', 'لقى ' + found.length);
ok(found.length === 1 && found[0].operation === 'OP-1', '١١) السطر اللي رجع مربوط بالنقلة صح');

// ---------- ٥) كشف مصاريف النقلة (اللي موجود على release) بيقرا نفس الربط ----------
db.prepare("INSERT INTO operations(code,offer,truck,client,supplier,from_place,to_place) VALUES('OP-1',NULL,NULL,'CL-1','SP-1','الإسكندرية','القاهرة')").run();
for (const x of R.expenses) db.prepare('INSERT INTO expenses(code,date,category,amount,method,payee,details,status,"operation",bearer,requested_by,ref_no,truck) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(x.code, x.date, x.category, x.amount, x.method, x.payee || null, null, x.status, x.operation, x.bearer, 'ops1', x.ref_no || null, null);
const RE = require('../roadexp');
const trip = RE.tripExpenses('OP-1');
ok(!!trip && (trip.expenses || []).length === 2, '١٢) كشف مصاريف النقلة بيجيب المصروفين المربوطين بالنقلة (معتمد + بانتظار)', trip ? 'عدد ' + (trip.expenses || []).length : 'مفيش');
ok(!!trip && Math.abs(trip.totals.all - 320) < 0.01, '١٣) إجمالي المسجّل على النقلة ٣٢٠ (٢٥٠ معتمد + ٧٠ بانتظار)', trip ? 'طلع ' + trip.totals.all : '');
ok(!!trip && Math.abs(trip.totals.approved - 250) < 0.01, '١٤) المعتمد على النقلة ٢٥٠ بس', trip ? 'طلع ' + trip.totals.approved : '');
ok(!!trip && (trip.expenses || []).map((r) => r.code).sort().join(',') === 'EXP-1,EXP-3', '١٥) الكشف فيه المصروفين المربوطين بس (EXP-1 وEXP-3) — مصروف بره النقلة مادخلش');

console.log(fails ? '\nFAILED: ' + fails : '\nUJ-EXP-03-1: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
