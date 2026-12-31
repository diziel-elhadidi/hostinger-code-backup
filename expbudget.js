'use strict';
// ============================================================================
// expbudget.js — UJ-EXPS-5: ميزانية لكل قسم + مقارنة فعلي بمخطط (شهرية).
//
// الفكرة: الميزانية رقم **مخطط** لكل (قسم · شهر). الفعلي بيتحسب من المصروفات المعتمدة
// اللي قسمها هو القسم ده في نفس الشهر. مفيش رقم مخترع في الكود: الميزانية تتسجل بفعل بشري،
// والفعلي مشتق من صفوف المصروفات نفسها.
//
// المصدر الوحيد للحساب: compute(rows, budgets) — دالة نقية (مفيش قاعدة بيانات ولا سيرفر)
// عشان تتحسب وتتست لوحدها، وتُستخدم من أي شاشة أو تقرير.
//
//   GET  /api/expense-budgets?period=YYYY-MM   { period, rows:[{dept, planned, actual, remaining, over}] }
//   POST /api/expense-budgets                  { dept, period:'YYYY-MM', amount }
//
// قرارات مبنية هنا: المرفوض والملغي والمسودة **مش مصروف** (مش بيدخل الفعلي)،
// والمصروف المعتمد بس اللي بيتحسب (نفس قاعدة UJ-EXPS-3 «المعتمد بس بيدخل حساب الربح»).
// ============================================================================
const DEPTS = ['operations', 'sales', 'accountant', 'hr', 'data', 'it', 'admin', 'executive'];
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const periodOf = (d) => String(d || '').slice(0, 7);

// ---- الحساب النقي: مخطط مقابل فعلي ----
// rows     : صفوف مصروفات { date, amount, dept|category, status }
// budgets  : صفوف ميزانية { dept, period, amount }
// deptOf   : دالة اختيارية تستخرج قسم الصف (افتراضيًا الصف نفسه)
function compute(rows, budgets, opts) {
  const period = String((opts && opts.period) || '');
  const deptOf = (opts && opts.deptOf) || ((x) => x.dept || '');
  const planned = new Map();
  for (const b of (budgets || [])) {
    if (period && String(b.period || '') !== period) continue;
    const k = String(b.dept || '');
    planned.set(k, r2((planned.get(k) || 0) + N(b.amount)));
  }
  const actual = new Map();
  for (const x of (rows || [])) {
    if (String(x.status || '') !== 'معتمد') continue;            // المعتمد بس (UJ-EXPS-3)
    if (period && periodOf(x.date) !== period) continue;         // نفس الشهر بس
    const k = String(deptOf(x) || '');
    if (!k) continue;
    actual.set(k, r2((actual.get(k) || 0) + N(x.amount)));
  }
  const keys = Array.from(new Set([...planned.keys(), ...actual.keys()])).filter(Boolean).sort();
  const out = keys.map((dept) => {
    const p = r2(planned.get(dept) || 0), a = r2(actual.get(dept) || 0);
    return { dept, planned: p, actual: a, remaining: r2(p - a), over: p > 0 && a > p, over_by: a > p ? r2(a - p) : 0, has_budget: p > 0 };
  });
  const tP = r2(out.reduce((s, x) => s + x.planned, 0)), tA = r2(out.reduce((s, x) => s + x.actual, 0));
  return { period, rows: out, totals: { planned: tP, actual: tA, remaining: r2(tP - tA), over: tP > 0 && tA > tP } };
}

// ---- التحقق من مدخلات الميزانية ----
function validate(input) {
  const b = input || {};
  const dept = String(b.dept || '').trim();
  if (!DEPTS.includes(dept)) return { ok: false, msg: 'قسم غير معروف: ' + (dept || '(فاضي)') + ' — الأقسام: ' + DEPTS.join(' · ') };
  const period = String(b.period || '').trim();
  if (!PERIOD_RE.test(period)) return { ok: false, msg: 'الشهر لازم يكون بصيغة YYYY-MM' };
  const amount = N(b.amount);
  if (!(amount >= 0)) return { ok: false, msg: 'المبلغ لازم يكون صفر أو أكبر' };
  return { ok: true, value: { dept, period, amount: r2(amount) } };
}


// ---- UJ-EXPS-6: تصنيف المصروف ثابت / متغير ----
// التصنيف **ميكانيزم** هنا؛ القايمة الافتراضية تحت محتاجة تأكيد محمد (أي فئة ثابت وأي فئة متغير)
// وبتتقرا من الإعدادات لو موجودة (settings.expense_type_map) قبل الافتراضي.
const TYPE_MAP_DEFAULT = {
  'إيجار': 'fixed', 'مرتبات وأجور': 'fixed', 'تراخيص ورسوم': 'fixed', 'تأمين': 'fixed',
  'كهرباء ومياه واتصالات': 'fixed', 'مصروفات إدارية': 'fixed',
  'صيانة': 'variable', 'وقود': 'variable', 'ضيافة وانتقالات': 'variable', 'أخرى': 'variable',
};
const TYPE_AR = { fixed: 'ثابت', variable: 'متغير', unknown: 'غير مصنّف' };
function typeOf(category, map) {
  const m = Object.assign({}, TYPE_MAP_DEFAULT, map || {});
  return m[String(category || '').trim()] || 'unknown';
}
// تجميع الفعلي (المعتمد بس) على ثابت/متغير لفترة، وبند «غير مصنّف» ظاهر مش مدسوس
function byType(rows, opts) {
  const period = String((opts && opts.period) || '');
  const map = (opts && opts.map) || null;
  const out = { fixed: 0, variable: 0, unknown: 0, total: 0, unknown_categories: [] };
  for (const x of (rows || [])) {
    if (String(x.status || '') !== 'معتمد') continue;
    if (period && periodOf(x.date) !== period) continue;
    const t = typeOf(x.category, map);
    out[t] = r2((out[t] || 0) + N(x.amount));
    out.total = r2(out.total + N(x.amount));
    if (t === 'unknown' && x.category && !out.unknown_categories.includes(x.category)) out.unknown_categories.push(x.category);
  }
  return out;
}

// ---- UJ-EXPS-10: تقرير شهري لكل قسم مقابل ميزانيته ----
// بيرجّع سلسلة شهور (الأحدث الأول) وكل شهر فيها صفوف الأقسام بنفس حساب compute()
function monthly(rows, budgets, opts) {
  const limit = Number((opts && opts.months) || 12);
  const periods = Array.from(new Set([
    ...(rows || []).map((x) => periodOf(x.date)),
    ...(budgets || []).map((b) => String(b.period || '')),
  ].filter((p) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p)))).sort().reverse().slice(0, limit);
  return periods.map((p) => Object.assign({ period: p }, compute(rows, budgets, { period: p, deptOf: (opts && opts.deptOf) })));
}


// ---- طبقة التخزين (نفس عقد باقي الموديولات: ensure(db) بياخد قاعدة better-sqlite3/node:sqlite) ----
function ensure(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS expense_budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dept TEXT NOT NULL, period TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0,
    by TEXT, at TEXT, updated_at TEXT, UNIQUE (dept, period))`);
  return true;
}
function upsert(db, input, user) {
  const v = validate(input);
  if (!v.ok) return v;
  ensure(db);
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO expense_budgets (dept, period, amount, by, at, updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(dept, period) DO UPDATE SET amount=excluded.amount, by=excluded.by, at=excluded.at, updated_at=excluded.updated_at`)
    .run(v.value.dept, v.value.period, v.value.amount, (user && (user.username || user.name)) || null, now, now);
  return { ok: true, value: v.value };
}
function listBudgets(db, period) {
  ensure(db);
  return period
    ? db.prepare('SELECT dept, period, amount FROM expense_budgets WHERE period=? ORDER BY dept').all(String(period))
    : db.prepare('SELECT dept, period, amount FROM expense_budgets ORDER BY period DESC, dept').all();
}

module.exports = { ensure, upsert, listBudgets, DEPTS, TYPE_MAP_DEFAULT, TYPE_AR, typeOf, byType, monthly, compute, validate, periodOf, r2 };
