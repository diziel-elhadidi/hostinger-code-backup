'use strict';
// ============================================================================
// exppay.js — UJ-EXPS-7: سداد المصروف كحركة مالية.
//
// المشكلة اللي بيحلها: المصروف كان بيوصل لـ«معتمد» وبس — مفيش سجل لإنه اتصرف فعلًا،
// ولا مين صرفه ولا بإيه ولا إيصاله. فالخزينة والدفتر مايعرفوش إن الفلوس خرجت.
//
// القاعدة: المصروف المعتمد بيتصرف على دفعات (سداد كامل أو جزئي). كل دفعة صف مستقل
// بتاريخها وطريقتها ومرجعها ومن صرفها. المصروف مايتقفلش «مدفوع» غير لما مجموع الدفعات = المبلغ.
//
// الدوال النقية (compute/validatePayment) هي المصدر الوحيد للحساب، عشان تتحسب وتتست لوحدها.
//
//   GET  /api/expense-payments?expense=EX-…    { expense, amount, paid, remaining, status, rows[] }
//   POST /api/expense-payments                 { expense, date, amount, method, ref_no }
// ============================================================================
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

const ST = { unpaid: 'غير مصروف', partial: 'مصروف جزئي', paid: 'مصروف' };

// حالة سداد مصروف من صفوف دفعاته
function compute(expense, payments) {
  const amount = r2(N(expense && expense.amount));
  const rows = (payments || []).filter((p) => String(p.voided || '') !== '1' && !p.voided_at);
  const paid = r2(rows.reduce((s, p) => s + N(p.amount), 0));
  const remaining = r2(Math.max(0, amount - paid));
  const status = paid <= 0 ? ST.unpaid : (remaining > 0 ? ST.partial : ST.paid);
  return { expense: String((expense && expense.code) || ''), amount, paid, remaining, status, over: paid > amount, rows };
}

// التحقق من دفعة جديدة: موجبة، ومش بتعدّي المتبقي، والمصروف لازم يكون معتمد
function validatePayment(expense, payments, input) {
  const b = input || {};
  if (!expense) return { ok: false, msg: 'المصروف غير موجود' };
  if (String(expense.status || '') !== 'معتمد') return { ok: false, msg: 'السداد للمصروف المعتمد بس (الحالة الحالية: ' + (expense.status || '—') + ')' };
  const amount = r2(N(b.amount));
  if (!(amount > 0)) return { ok: false, msg: 'مبلغ الدفعة لازم يكون أكبر من صفر' };
  const st = compute(expense, payments);
  if (amount > st.remaining) return { ok: false, msg: 'الدفعة ' + amount + ' أكبر من المتبقي ' + st.remaining + ' على المصروف ' + st.expense };
  if (!String(b.date || '').trim()) return { ok: false, msg: 'تاريخ الدفعة مطلوب' };
  if (!String(b.method || '').trim()) return { ok: false, msg: 'طريقة الدفع مطلوبة' };
  return { ok: true, value: { expense: st.expense, date: String(b.date).trim(), amount, method: String(b.method).trim(), ref_no: String(b.ref_no || '').trim() || null } };
}


// ---- طبقة التخزين ----
function ensure(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS expense_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expense TEXT NOT NULL, date TEXT NOT NULL, amount REAL NOT NULL,
    method TEXT, ref_no TEXT, by TEXT, at TEXT, voided_at TEXT, void_reason TEXT)`);
  return true;
}
function listOf(db, expenseCode) {
  ensure(db);
  return db.prepare('SELECT id, expense, date, amount, method, ref_no, by, at, voided_at FROM expense_payments WHERE expense=? ORDER BY date, id').all(String(expenseCode || ''));
}
function addPayment(db, expense, input, user) {
  const rows = listOf(db, expense && expense.code);
  const v = validatePayment(expense, rows, input);
  if (!v.ok) return v;
  ensure(db);
  const now = new Date().toISOString();
  const info = db.prepare('INSERT INTO expense_payments (expense, date, amount, method, ref_no, by, at) VALUES (?,?,?,?,?,?,?)')
    .run(v.value.expense, v.value.date, v.value.amount, v.value.method, v.value.ref_no, (user && (user.username || user.name)) || null, now);
  return { ok: true, id: info.lastInsertRowid, value: v.value, state: compute(expense, listOf(db, v.value.expense)) };
}

module.exports = { ensure, listOf, addPayment, ST, compute, validatePayment };
