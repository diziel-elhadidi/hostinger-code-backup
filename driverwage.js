'use strict';
// ============================================================================
// driverwage.js — P40 · DRIVER-MONEY-MISSING-3-OF-5
//   أجرة السواق كانت بتتحسب في compute (driver_wage_eff) ومحدش بيعرضها ولا بيسددها.
//   الموديول ده بيضيف الحاجتين الناقصتين بس:
//     ١) عمود «مصروف الطريق» على النقلة (operations.road_expense) — تكلفة على المالك مش على العميل.
//     ٢) جدول سداد أجرة السواق (driver_wage_payments) مع معاينة **قبل** أي دفع.
//
//   ⚠ النسبة ما بتتغيّرش هنا: بتتقرا من pricelayer.driverPct() زي ما هي (١٥٪ افتراضي).
//   ⚠ المعاينة بترجّع المعادلة والأرقام، والدفع بيرفض لو المبلغ أكبر من المتبقي.
//
//   GET  /api/driver-wage/preview?op=CODE          المعادلة والأرقام قبل الدفع
//   POST /api/driver-wage/pay                      { op, amount, method?, note? }
//   GET  /api/driver-wage/payments?op=CODE|driver=CODE
//   POST /api/driver-wage/road-expense             { op, amount, note? }
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'data', 'operations', 'accountant', 'sales'];
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;
const N = (v) => (v == null || v === '' ? 0 : +v);
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS driver_wage_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    driver TEXT,
    amount REAL NOT NULL,
    method TEXT,
    note TEXT,
    paid_at TEXT NOT NULL,
    by_user TEXT,
    created_at TEXT
  )`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS driver_wage_payments_op ON driver_wage_payments(operation)'); } catch (e) { }
  const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  if (!cols.includes('road_expense')) { try { D.db.exec('ALTER TABLE operations ADD COLUMN road_expense REAL'); } catch (e) { } }
  ready = true;
}

function opRow(code) { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(clip(code, 60)) || null; }

// نفس حساب compute.js:434-441 من غير أي تغيير في النسبة أو الأساس.
function wageOf(o) {
  const PL = require('./pricelayer');
  const K = require('./compute');
  // نولون المالك من نفس دالة compute (supplierTotal) — مفيش حساب تاني من الصفر
  const base = (() => { try { const v = K.supplierTotal(o); return v == null ? 0 : r2(N(v)); } catch (e) { return 0; } })();
  const pct = PL.driverPct();
  const manual = N(o.driver_wage) > 0 ? r2(N(o.driver_wage)) : null;
  const wage = manual != null ? manual : r2(base * pct);
  return { pct, manual, base, wage, source: manual != null ? 'manual' : 'pct' };
}

function paidTotal(op) {
  const r = D.db.prepare('SELECT COALESCE(SUM(amount),0) s FROM driver_wage_payments WHERE operation=?').get(clip(op, 60)) || { s: 0 };
  return r2(N(r.s));
}

function preview(code) {
  ensure();
  const o = opRow(code); if (!o) throw nf('النقلة غير موجودة: ' + clip(code, 60));
  const w = wageOf(o);
  const paid = paidTotal(o.code);
  const road = r2(N(o.road_expense));
  const equation = w.source === 'manual'
    ? 'أجرة مكتوبة بيد المالك: ' + w.wage + ' (النسبة ' + Math.round(w.pct * 100) + '٪ مش مستخدمة)'
    : 'نولون المالك ' + w.base + ' × ' + Math.round(w.pct * 100) + '٪ = ' + w.wage;
  return {
    op: o.code, driver: o.driver || null, status: o.status || null,
    pct: w.pct, base: w.base, wage: w.wage, source: w.source, equation,
    road_expense: road, paid, remaining: r2(w.wage - paid),
    can_pay: r2(w.wage - paid) > 0,
  };
}

function pay(body, u) {
  ensure();
  if (!u || !STAFF.includes(u.role)) throw forbid('سداد أجرة السواق للموظفين بس');
  const p = preview(body && body.op);
  const amount = r2(N(body && body.amount));
  if (!(amount > 0)) throw err('المبلغ لازم يكون أكبر من صفر');
  if (amount > p.remaining + 0.009) throw err('المبلغ أكبر من المتبقي (' + p.remaining + ')');
  const now = D.now();
  const info = D.db.prepare('INSERT INTO driver_wage_payments(operation,driver,amount,method,note,paid_at,by_user,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(p.op, p.driver, amount, clip(body && body.method, 40) || null, clip(body && body.note, 300) || null, now, u.username || u.name || null, now);
  try { D.audit(u.username || 'system', 'driver_wage_pay', 'operations', p.op, { amount, method: clip(body && body.method, 40) || null, wage: p.wage, remaining_after: r2(p.remaining - amount) }); } catch (e) { }
  return { ok: true, id: info.lastInsertRowid, op: p.op, amount, equation: p.equation, paid: r2(p.paid + amount), remaining: r2(p.remaining - amount) };
}

function roadExpense(body, u) {
  ensure();
  if (!u || !STAFF.includes(u.role)) throw forbid('مصروف الطريق للموظفين بس');
  const o = opRow(body && body.op); if (!o) throw nf('النقلة غير موجودة');
  const amount = r2(N(body && body.amount));
  if (amount < 0) throw err('المبلغ مايكونش سالب');
  D.db.prepare('UPDATE operations SET road_expense=?, updated_at=? WHERE code=?').run(amount, D.now(), o.code);
  try { D.audit(u.username || 'system', 'road_expense_set', 'operations', o.code, { amount, note: clip(body && body.note, 200) || null }); } catch (e) { }
  return { ok: true, op: o.code, road_expense: amount };
}

function payments(q) {
  ensure();
  const op = clip(q && q.op, 60), drv = clip(q && q.driver, 60);
  const rows = op
    ? D.db.prepare('SELECT * FROM driver_wage_payments WHERE operation=? ORDER BY id DESC').all(op)
    : D.db.prepare('SELECT * FROM driver_wage_payments WHERE driver=? ORDER BY id DESC').all(drv);
  return { rows, total: r2(rows.reduce((s, x) => s + N(x.amount), 0)) };
}

async function route(ctx) {
  const { p, method, u, send, readBody, url } = ctx;
  if (!p || p[0] !== 'driver-wage') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET' && p[1] === 'preview') { const q = url && url.searchParams; send(ctx.res, 200, preview(q && q.get('op'))); return true; }
  if (method === 'GET' && p[1] === 'payments') { const q = url && url.searchParams; send(ctx.res, 200, payments({ op: q && q.get('op'), driver: q && q.get('driver') })); return true; }
  if (method === 'POST' && p[1] === 'pay') { send(ctx.res, 200, pay(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] === 'road-expense') { send(ctx.res, 200, roadExpense(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, preview, pay, payments, roadExpense, wageOf, paidTotal, ensure, STAFF };
