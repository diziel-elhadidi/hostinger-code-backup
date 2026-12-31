'use strict';
// expapi.js — ربط وحدات المصاريف والمستندات بالسيرفر.
//   UJ-EXPS-5  ميزانية لكل قسم            GET/POST /api/expense-budgets
//   UJ-EXPS-6  تصنيف ثابت/متغير           GET      /api/expense-budgets?period=YYYY-MM&types=1
//   UJ-EXPS-7  سداد المصروف كحركة          GET/POST /api/expense-payments
//   UJ-EXPS-10 تقرير شهري لكل قسم          GET      /api/expense-budgets?period=YYYY-MM
//   UJ-PAY-04-2 سلسلة مسؤولية المستند      GET/POST /api/doc-chain
//   UJ-CP-8    تعويض تأخير التسليم         GET      /api/delay-comp?operation=OP-…
//
// كل الحساب في الموديولات النقية (expbudget/exppay/docchain/delaycomp) — هنا الجلب والكتابة بس.
// أرقام تعويض التأخير من الإعدادات وافتراضيها صفر = مطفّي.
const D = require('./db');
const EB = require('./expbudget');
const EP = require('./exppay');
const DC = require('./docchain');
const DL = require('./delaycomp');

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS expense_budgets(
    id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, period TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0, note TEXT, created_at TEXT NOT NULL, created_by TEXT,
    UNIQUE(dept, period))`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS expense_payments(
    id INTEGER PRIMARY KEY AUTOINCREMENT, expense TEXT NOT NULL, date TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0, method TEXT, ref_no TEXT, note TEXT,
    created_at TEXT NOT NULL, created_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS expense_payments_exp ON expense_payments(expense)');
  D.db.exec(`CREATE TABLE IF NOT EXISTS doc_chain(
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, kind TEXT NOT NULL,
    from_holder TEXT, to_holder TEXT NOT NULL, at TEXT NOT NULL, note TEXT,
    created_at TEXT NOT NULL, created_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS doc_chain_op ON doc_chain(operation, kind)');
}

// صفوف القاعدة (from_holder/to_holder) → الشكل النقي اللي الموديول بيفهمه (from/to)
const mapChain = (rows) => (rows || []).map((r) => ({ id: r.id, from: r.from_holder, to: r.to_holder, at: r.at, note: r.note, voided: r.voided }));
const monthOf = (d) => String(d || '').slice(0, 7);
const isCancelled = (s) => /ملغ|مرفوض|مسودة/.test(String(s || ''));

function expenseRows(period) {
  let rows = [];
  try { rows = D.db.prepare('SELECT * FROM expenses').all(); } catch (e) { rows = []; }
  return rows.filter((r) => {
    const st = String(r.status || r.state || r.approval || '');
    if (isCancelled(st)) return false;                 // المرفوض والملغي والمسودة مش مصروف
    return !period || monthOf(r.date || r.expense_date) === period;
  }).map((r) => ({ dept: String(r.dept || '').trim() || 'غير محدد', date: r.date || r.expense_date || '', amount: Number(r.amount) || 0, category: r.category || '', status: r.status || r.state || r.approval || '' }));
}
function budgetsOf(period) {
  try { return D.db.prepare('SELECT dept, amount FROM expense_budgets WHERE period=?').all(period).map((r) => ({ dept: r.dept, amount: Number(r.amount) || 0 })); } catch (e) { return []; }
}

async function route({ req, res, url, p, method, u, send, readBody, forbid, bad }) {
  const ROOTS = ['expense-budgets', 'expense-payments', 'doc-chain', 'delay-comp'];
  if (!ROOTS.includes(p[0])) return false;
  if (!u) return send(res, 401, { error: 'سجّل الدخول' }), true;
  ensure();
  const P = require('./perms');
  const canRead = P.can(u, 'expenses', 'view') || P.isOwner(u);
  const canWrite = P.can(u, 'expenses', 'edit') || P.isOwner(u);
  const q = (url && url.searchParams) || new URLSearchParams();

  // ---- ميزانية + تقرير شهري + تصنيف ----
  if (p[0] === 'expense-budgets') {
    if (method === 'GET') {
      if (!canRead) throw forbid('الميزانية للمصروفات — مش من صلاحيتك');
      const period = String(q.get('period') || '').trim() || require('./dzday').today().slice(0, 7);
      const rows = expenseRows(period), bud = budgetsOf(period);
      const out = EB.compute(rows, bud);
      const extra = { period, depts: EB.DEPTS, type_map: EB.TYPE_MAP_DEFAULT, by_type: EB.byType(rows), monthly: EB.monthly(expenseRows(null), null) };
      return send(res, 200, Object.assign({}, out, extra)), true;
    }
    if (method === 'POST') {
      if (!canWrite) throw forbid('تسجيل الميزانية للمالك أو الحسابات');
      const b = await readBody(req);
      const v = EB.validate(b);
      if (!v.ok) throw bad(v.msg);
      const bv = v.value;
      D.db.prepare('INSERT INTO expense_budgets(dept,period,amount,note,created_at,created_by) VALUES(?,?,?,?,?,?) ON CONFLICT(dept,period) DO UPDATE SET amount=excluded.amount, note=excluded.note')
        .run(bv.dept, bv.period, bv.amount, b.note ? String(b.note).slice(0, 300) : null, D.now(), u.username);
      try { D.audit(u.username, 'expense_budget', 'expense_budgets', bv.dept + '|' + bv.period, { amount: bv.amount }); } catch (e) { }
      return send(res, 200, { ok: true, dept: bv.dept, period: bv.period, amount: bv.amount }), true;
    }
  }

  // ---- سداد المصروف ----
  if (p[0] === 'expense-payments') {
    if (!canRead) throw forbid('سداد المصروفات — مش من صلاحيتك');
    if (method === 'GET') {
      const code = String(q.get('expense') || '').trim();
      if (!code) throw bad('كود المصروف مطلوب');
      const ex = D.db.prepare('SELECT * FROM expenses WHERE code=?').get(code);
      if (!ex) throw bad('المصروف غير موجود: ' + code);
      const pays = D.db.prepare('SELECT * FROM expense_payments WHERE expense=? ORDER BY id').all(code);
      return send(res, 200, Object.assign({ expense: code }, EP.compute(ex, pays))), true;
    }
    if (method === 'POST') {
      if (!canWrite) throw forbid('تسجيل السداد للمالك أو الحسابات');
      const b = await readBody(req);
      const code = String(b.expense || '').trim();
      const ex = D.db.prepare('SELECT * FROM expenses WHERE code=?').get(code);
      if (!ex) throw bad('المصروف غير موجود: ' + code);
      const pays = D.db.prepare('SELECT * FROM expense_payments WHERE expense=? ORDER BY id').all(code);
      const v = EP.validatePayment(ex, pays, b);
      if (!v.ok) throw bad(v.msg);
      const pv = v.value;
      const id = Number(D.db.prepare('INSERT INTO expense_payments(expense,date,amount,method,ref_no,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)')
        .run(code, pv.date, pv.amount, pv.method || null, pv.ref_no || null, b.note ? String(b.note).slice(0, 300) : null, D.now(), u.username).lastInsertRowid);
      try { D.audit(u.username, 'expense_payment', 'expense_payments', String(id), { expense: code, amount: pv.amount }); } catch (e) { }
      const after = D.db.prepare('SELECT * FROM expense_payments WHERE expense=? ORDER BY id').all(code);
      return send(res, 200, Object.assign({ ok: true, id }, EP.compute(ex, after))), true;
    }
  }

  // ---- سلسلة مسؤولية المستند ----
  if (p[0] === 'doc-chain') {
    if (!canRead) throw forbid('سجل المستند — مش من صلاحيتك');
    const op = String(q.get('operation') || '').trim();
    const kind = String(q.get('kind') || 'bol').trim();
    if (method === 'GET') {
      if (!op) throw bad('كود النقلة مطلوب');
      const rows = D.db.prepare('SELECT * FROM doc_chain WHERE operation=? AND kind=? ORDER BY id').all(op, kind);
      const ch = mapChain(rows);
      const st = DC.chainOk(ch);
      return send(res, 200, { operation: op, kind, holder: DC.holderOf(ch), ok: st.ok, gaps: st.gaps, rows, holders: DC.HOLDERS }), true;
    }
    if (method === 'POST') {
      if (!canWrite) throw forbid('تسجيل تسليم المستند للمالك أو الحسابات أو التشغيل');
      const b = await readBody(req);
      const opc = String(b.operation || '').trim(), k = String(b.kind || 'bol').trim();
      const rows = D.db.prepare('SELECT * FROM doc_chain WHERE operation=? AND kind=? ORDER BY id').all(opc, k);
      const v = DC.validate(mapChain(rows), b);
      if (!v.ok) throw bad(v.msg);
      const dv = v.value;
      const id = Number(D.db.prepare('INSERT INTO doc_chain(operation,kind,from_holder,to_holder,at,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)')
        .run(opc, k, dv.from || null, dv.to, dv.at, b.note ? String(b.note).slice(0, 300) : null, D.now(), u.username).lastInsertRowid);
      try { D.audit(u.username, 'doc_chain', 'doc_chain', String(id), { operation: opc, kind: k, to: dv.to }); } catch (e) { }
      return send(res, 200, { ok: true, id, holder: dv.to }), true;
    }
  }

  // ---- تعويض تأخير التسليم (الأرقام من الإعدادات، الافتراضي صفر = مطفّي) ----
  if (p[0] === 'delay-comp' && method === 'GET') {
    if (!canRead) throw forbid('تعويض التأخير — مش من صلاحيتك');
    const opc = String(q.get('operation') || '').trim();
    if (!opc) throw bad('كود النقلة مطلوب');
    const op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(opc);
    if (!op) throw bad('النقلة غير موجودة: ' + opc);
    const S = D.getSettings() || {};
    return send(res, 200, Object.assign({ operation: opc }, DL.compute(op, S))), true;
  }
  return false;
}

module.exports = { route, ensure, expenseRows, budgetsOf };
