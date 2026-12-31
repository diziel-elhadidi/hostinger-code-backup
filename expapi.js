'use strict';
// expapi.js — ربط وحدات المصاريف والمستندات بالسيرفر.
//   UJ-EXPS-5  ميزانية لكل قسم            GET/POST /api/expense-budgets
//   UJ-EXPS-6  تصنيف ثابت/متغير           GET      /api/expense-budgets?period=YYYY-MM  (by_type + type_map)
//   UJ-EXPS-7  سداد المصروف               GET/POST /api/expense-payments
//   UJ-EXPS-10 تقرير شهري لكل قسم          GET      /api/expense-budgets?period=YYYY-MM
//   UJ-PAY-04-2 سلسلة مسؤولية المستند      GET/POST /api/doc-chain
//   UJ-CP-8    تعويض تأخير التسليم         GET      /api/delay-comp?operation=OP-…
//
// الحساب والتخزين في الموديولات (expbudget/exppay/docchain/delaycomp) — هنا الجلب والرد بس.
const D = require('./db');
const EB = require('./expbudget');
const EP = require('./exppay');
const DC = require('./docchain');
const DL = require('./delaycomp');
const perms = require('./perms');

const monthOf = (d) => String(d || '').slice(0, 7);
const isDead = (s) => /ملغ|مرفوض|مسودة/.test(String(s || ''));

// المصروفات اللي بتدخل حساب الميزانية: المعتمد بس، ومش الملغي/المرفوض
function budgetExpenseRows(period) {
  let rows = [];
  try { rows = D.db.prepare('SELECT code, date, category, amount, status, dept FROM expenses').all(); } catch (e) { rows = []; }
  return rows.filter((r) => !isDead(r.status)).map((r) => ({ code: r.code, dept: String(r.dept || '').trim(), date: r.date || '', amount: Number(r.amount) || 0, category: r.category || '', status: r.status || '' }));
}

function todayMonth() { try { return require('./dzday').today().slice(0, 7); } catch (e) { return new Date().toISOString().slice(0, 7); } }

async function route({ req, res, url, p, method, u, send, readBody, forbid, bad }) {
  if (!['expense-budgets', 'expense-payments', 'doc-chain', 'delay-comp'].includes(p[0])) return false;
  if (!u) throw Object.assign(new Error('سجّل الدخول'), { status: 401 });
  const canRead = perms.can(u, 'expenses', 'view') || perms.isOwner(u);
  const canWrite = perms.can(u, 'expenses', 'edit') || perms.isOwner(u);
  const q = (url && url.searchParams) || new URLSearchParams();
  const now = () => new Date().toISOString();

  // ---- ميزانية + تقرير شهري + تصنيف ثابت/متغير ----
  if (p[0] === 'expense-budgets') {
    if (method === 'GET') {
      if (!canRead) throw forbid('الميزانية للمصروفات — مش من صلاحيتك');
      const period = String(q.get('period') || '').trim() || todayMonth();
      const bud = EB.listBudgets(D.db, period);
      const all = budgetExpenseRows(period);
      const out = EB.compute(all, bud, { period });   // الشهر بيتفلتر جوه compute (نفس مصدر الحساب)
      return send(res, 200, Object.assign({}, out, {
        depts: EB.DEPTS, type_map: EB.TYPE_MAP_DEFAULT, type_ar: EB.TYPE_AR,
        by_type: EB.byType(all), monthly: EB.monthly(budgetExpenseRows(null), null),
      })), true;
    }
    if (method === 'POST') {
      if (!canWrite) throw forbid('تسجيل الميزانية للمالك أو الحسابات');
      const b = await readBody(req);
      const r = EB.upsert(D.db, b, u);
      if (!r.ok) throw bad(r.msg);
      try { D.audit(u.username, 'expense_budget', 'expense_budgets', r.value.dept + '|' + r.value.period, { amount: r.value.amount }); } catch (e) { }
      return send(res, 200, { ok: true, dept: r.value.dept, period: r.value.period, amount: r.value.amount }), true;
    }
  }

  // ---- سداد المصروف ----
  if (p[0] === 'expense-payments') {
    if (!canRead) throw forbid('سداد المصروفات — مش من صلاحيتك');
    const code = String(q.get('expense') || '').trim();
    const body = (method === 'POST') ? await readBody(req) : {};
    const expCode = code || String(body.expense || '').trim();
    if (!expCode) throw bad('كود المصروف مطلوب');
    const ex = D.db.prepare('SELECT * FROM expenses WHERE code=?').get(expCode);
    if (!ex) throw bad('المصروف غير موجود: ' + expCode);
    if (method === 'GET') return send(res, 200, EP.compute(ex, EP.listOf(D.db, expCode))), true;
    if (method === 'POST') {
      if (!canWrite) throw forbid('تسجيل السداد للمالك أو الحسابات');
      const r = EP.addPayment(D.db, ex, body, u);
      if (!r.ok) throw bad(r.msg);
      try { D.audit(u.username, 'expense_payment', 'expense_payments', String(r.id), { expense: expCode, amount: r.value.amount }); } catch (e) { }
      return send(res, 200, Object.assign({ ok: true, id: r.id }, r.state)), true;
    }
  }

  // ---- سلسلة مسؤولية المستند ----
  if (p[0] === 'doc-chain') {
    if (!canRead) throw forbid('سجل المستند — مش من صلاحيتك');
    const op = String(q.get('operation') || '').trim();
    const kind = String(q.get('kind') || 'bol').trim();
    if (method === 'GET') {
      if (!op) throw bad('كود النقلة مطلوب');
      const rows = DC.listOf(D.db, op, kind);
      const st = DC.chainOk(rows);
      return send(res, 200, { operation: op, kind, holder: DC.holderOf(rows), ok: st.ok, gaps: st.gaps, rows, holders: DC.HOLDERS }), true;
    }
    if (method === 'POST') {
      if (!canWrite) throw forbid('تسجيل تسليم المستند للمالك أو الحسابات أو التشغيل');
      const b = await readBody(req);
      const opc = String(b.operation || '').trim(), k = String(b.kind || 'bol').trim();
      if (!opc) throw bad('كود النقلة مطلوب');
      const r = DC.addHandoff(D.db, opc, k, b, u);
      if (!r.ok) throw bad(r.msg);
      try { D.audit(u.username, 'doc_chain', 'doc_chain', String(r.id), { operation: opc, kind: k, to: r.value.to }); } catch (e) { }
      return send(res, 200, { ok: true, id: r.id, holder: r.holder, rows: DC.listOf(D.db, opc, k) }), true;
    }
  }

  // ---- تعويض تأخير التسليم (الأرقام من الإعدادات، الافتراضي صفر = مطفّي) ----
  if (p[0] === 'delay-comp' && method === 'GET') {
    if (!canRead) throw forbid('تعويض التأخير — مش من صلاحيتك');
    const opc = String(q.get('operation') || '').trim();
    if (!opc) throw bad('كود النقلة مطلوب');
    const op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(opc);
    if (!op) throw bad('النقلة غير موجودة: ' + opc);
    return send(res, 200, Object.assign({ operation: opc }, DL.compute(op, D.getSettings() || {}))), true;
  }
  return false;
}

module.exports = { route, budgetExpenseRows };
