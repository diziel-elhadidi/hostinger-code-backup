'use strict';
// ============================================================================
// expsplit.js — UJ-EXPS-8 (2026-12-20): مصروف على أكتر من نقلة.
// المشكلة: المصروف بيتسجل على شاحنة أو «عام» — مفيش توزيع على أكتر من نقلة،
//   فتكلفة النقلة في التقارير ناقصة.
// الحل: جدول توزيع expense_splits يربط المصروف بنقلات ببنود مبالغ.
//   القاعدة: مجموع التوزيع = مبلغ المصروف بالظبط (فرق أقل من قرش = مرفوض)،
//   مفيش نقلتين متكررتين، والنقلة الملغاة ماياخدش عليها توزيع.
//   مفيش قيد مالي جديد: التوزيع بيعيد توزيع مصروف موجود على حساب النقلات — مش بيدفع ولا بيقيّد.
//   GET  /api/expense-splits/:expense            توزيع مصروف + الباقي غير الموزع
//   GET  /api/expense-splits?unallocated=1       مصاريف ليها باقي غير موزع
//   GET  /api/expense-splits/by-operation/:op    تكلفة نقلة من المصاريف الموزعة
//   POST /api/expense-splits/:expense            { lines:[{operation, amount}], note? }
// ============================================================================
const D = require('./db');

const WRITE = ['admin', 'executive', 'fin_mgr', 'acc_mgr', 'accountant'];
const READ = WRITE.concat(['operations', 'ops_mgr', 'reviewer', 'reports']);
const DEAD = ['مرفوض', 'ملغى', 'ملغاة', 'ملغيه'];
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

D.db.exec(`CREATE TABLE IF NOT EXISTS expense_splits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expense TEXT NOT NULL,
  operation TEXT NOT NULL,
  amount REAL NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
)`);
D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS expense_splits_uq ON expense_splits(expense, operation)');
D.db.exec('CREATE INDEX IF NOT EXISTS expense_splits_op ON expense_splits(operation)');
D.db.exec(`CREATE TABLE IF NOT EXISTS expense_split_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, expense TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT, by TEXT
)`);

function expenseOf(code) { return D.db.prepare('SELECT * FROM expenses WHERE 1=1' + D.noTest('expenses') + ' AND code=?').get(String(code || '')) || null; }
function opOf(code) { try { return D.db.prepare('SELECT code,status,truck,offer FROM operations WHERE 1=1' + D.noTest('operations') + ' AND  code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function rowsOf(expense) { return D.db.prepare('SELECT * FROM expense_splits WHERE expense=? ORDER BY id').all(String(expense || '')); }

// توزيع مصروف: استبدال كامل داخل معاملة واحدة (يا كله يا مفيش)
function set(expense, body, u) {
  const ex = expenseOf(expense); if (!ex) throw nf('المصروف ' + expense + ' غير موجود');
  const st = String(ex.status || '');
  if (DEAD.includes(st)) throw err('المصروف ' + ex.code + ' حالته «' + st + '» — مايتوزعش');
  const total = r2(ex.amount);
  const lines = Array.isArray(body && body.lines) ? body.lines : [];
  if (!lines.length) throw err('ابعت بنود التوزيع: نقلات ومبالغ');
  const seen = new Set(); const clean = [];
  for (const l of lines) {
    const op = String((l && l.operation) || '').trim();
    if (!op) throw err('بند من غير كود نقلة');
    if (seen.has(op)) throw err('النقلة ' + op + ' متكررة في التوزيع');
    seen.add(op);
    const o = opOf(op); if (!o) throw err('النقلة ' + op + ' غير موجودة');
    if (String(o.status || '') === 'ملغاة') throw err('النقلة ' + op + ' ملغاة — ماياخدش عليها مصروف');
    const amt = num(l.amount);
    if (!Number.isFinite(amt) || amt <= 0) throw err('مبلغ التوزيع على ' + op + ' يجب أن يكون أكبر من صفر');
    clean.push({ operation: op, amount: amt, note: (l.note ? String(l.note).slice(0, 200) : null) });
  }
  const sum = r2(clean.reduce((s, x) => s + x.amount, 0));
  if (Math.abs(sum - total) > 0.01) throw err('مجموع التوزيع ' + sum + ' يجب أن يساوي مبلغ المصروف ' + total + ' (الفرق ' + r2(total - sum) + ')');
  D.tx(() => {
    D.db.prepare('DELETE FROM expense_splits WHERE expense=?').run(ex.code);
    for (const c of clean) D.db.prepare('INSERT INTO expense_splits(expense,operation,amount,note,created_at,created_by) VALUES(?,?,?,?,?,?)')
      .run(ex.code, c.operation, c.amount, c.note, D.now(), (u && u.username) || null);
    D.db.prepare('INSERT INTO expense_split_events(expense,at,kind,detail,by) VALUES(?,?,?,?,?)')
      .run(ex.code, D.now(), 'set', JSON.stringify(clean), (u && u.username) || 'system');
  });
  try { D.audit((u && u.username) || 'system', 'expense_split', 'expenses', ex.code, { total, lines: clean.length }); } catch (e) { }
  return view(ex.code);
}

function view(expense) {
  const ex = expenseOf(expense); if (!ex) throw nf('المصروف ' + expense + ' غير موجود');
  const rows = rowsOf(ex.code);
  const allocated = r2(rows.reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const total = r2(ex.amount);
  return {
    expense: ex.code, date: ex.date, category: ex.category, total, allocated,
    unallocated: r2(total - allocated), fully: Math.abs(total - allocated) <= 0.01,
    lines: rows.map((x) => ({ operation: x.operation, amount: Number(x.amount), note: x.note || '', at: x.created_at })),
  };
}

// مصاريف ليها باقي غير موزع (أو مش متوزعة خالص)
function unallocated() {
  const exs = D.db.prepare('SELECT * FROM expenses WHERE 1=1' + D.noTest('expenses') + '').all().filter((e) => !DEAD.includes(String(e.status || '')));
  const out = [];
  for (const ex of exs) {
    const rows = rowsOf(ex.code); const allocated = r2(rows.reduce((s, x) => s + (Number(x.amount) || 0), 0));
    const total = r2(ex.amount); const left = r2(total - allocated);
    if (left > 0.01) out.push({ expense: ex.code, date: ex.date, category: ex.category, total, allocated, unallocated: left, lines: rows.length });
  }
  return out.sort((a, b) => b.unallocated - a.unallocated);
}

// تكلفة نقلة من المصاريف الموزعة عليها
function byOperation(op) {
  const o = opOf(op); if (!o) throw nf('النقلة ' + op + ' غير موجودة');
  const rows = D.db.prepare('SELECT s.*, e.category, e.date FROM expense_splits s LEFT JOIN expenses e ON e.code=s.expense WHERE s.operation=? ORDER BY s.id').all(String(op));
  const total = r2(rows.reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const byCat = {};
  for (const x of rows) { const k = x.category || 'غير مصنف'; byCat[k] = r2((byCat[k] || 0) + (Number(x.amount) || 0)); }
  return { operation: String(op), status: o.status, total, lines: rows.map((x) => ({ expense: x.expense, category: x.category || '', amount: Number(x.amount) })), by_category: byCat };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'expense-splits') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (!READ.includes(u.role)) throw forbid('توزيع المصاريف على النقلات للحسابات والإدارة');
  if (method === 'GET' && p[1] === 'by-operation' && p[2]) { send(ctx.res, 200, byOperation(decodeURIComponent(p[2]))); return true; }
  if (method === 'GET' && p[1] && p[1] !== 'unallocated') { send(ctx.res, 200, view(decodeURIComponent(p[1]))); return true; }
  if (method === 'GET') {
    const q = ctx.url && ctx.url.searchParams;
    if (q && q.get('unallocated') === '1') { send(ctx.res, 200, { rows: unallocated() }); return true; }
    send(ctx.res, 200, { rows: unallocated() }); return true;
  }
  if (method === 'POST' && p[1]) {
    if (!WRITE.includes(u.role)) throw forbid('التوزيع للحسابات والمدير المالي');
    send(ctx.res, 200, set(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true;
  }
  return false;
}

module.exports = { set, view, unallocated, byOperation, rowsOf, route, WRITE, READ };
