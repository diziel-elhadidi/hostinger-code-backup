'use strict';
/* ============================================================================
   roadexp.js — مصاريف الطريق وربطها بالنقلة والعربية
   ----------------------------------------------------------------------------
   بنود الحزمة: UJ-EXP-03 (كارتة/بوابات/موازين) · UJ-EXP-03-1 (ربط المصروف بالنقلة)
   · UJ-EXP-06 (النثريات وسقفها اليومي) · UJ-EXP-10 (كشف مصاريف العربية)
   · UJ-ORDER-14 (مصاريف الطريق على الطلب) · UJ-DRIVER-12 (مصروف الطريق على النقلة)

   قاعدة محمد الثابتة: **صفر صرف تلقائي**. أي مصروف بيتسجل «بانتظار الاعتماد»،
   والمحاسب هو اللي يعتمده. الملف ده مابيصرفش ولا بيعتمد حاجة لوحده — بيقيس، بيربط، وبيعرض.
   ============================================================================ */
const D = require('./db');

// المصدر الواحد: meta.DEFAULT_LISTS.expense_road_categories (كانت مكتوبة هنا كمان)
const ROAD_CATS = (() => { try { const l = require('./meta').DEFAULT_LISTS.expense_road_categories; return Array.isArray(l) && l.length ? l.slice() : []; } catch (e) { return []; } })();
const PETTY_DEFAULT = 'نثريات';
const BEARERS = ['على العميل', 'على الشركة', 'على المورد'];
const OPEN_STATUS = 'بانتظار الاعتماد';

function cfg() {
  const S = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const cap = Number.isFinite(+S.petty_cash_daily_cap) ? +S.petty_cash_daily_cap : 300;
  return { cap, petty: String(S.petty_cash_category || PETTY_DEFAULT) };
}

function err(msg) { const e = new Error(msg); e.status = 400; return e; }

// ---- سقف النثريات اليومي لكل شخص: فوق السقف مرفوض قبل الحفظ (والاعتماد للمحاسب برضه) ----
function validateNew(row, u) {
  const c = cfg();
  if (String((row && row.category) || '').trim() !== c.petty) return true;
  if (!(c.cap > 0)) return true;
  const who = String((row && row.requested_by) || (u && u.username) || '');
  const day = String((row && row.date) || D.now().slice(0, 10));
  const spent = (() => { try { return +D.db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM expenses WHERE 1=1" + D.noTest('expenses') + " AND category=? AND date=? AND COALESCE(requested_by,'')=? AND COALESCE(status,'')<>'ملغى'").get(c.petty, day, who).s || 0; } catch (e) { return 0; } })();
  const total = Math.round((spent + (+row.amount || 0)) * 100) / 100;
  if (total > c.cap) throw err(`سقف النثريات اليومي ${c.cap} ج. اتسجل النهارده ${spent} ج، وده المبلغ هيوصل ${total} ج — فوق السقف تحتاج موافقة مسبقة من مدير الحسابات، وأي حال يجب أن المحاسب يعتمده.`);
  return true;
}

// ---- مصاريف النقلة: من سجل المصروفات (operation) + مصاريف الطلب المرتبطة (request_expenses) ----
function tripExpenses(code) {
  const op = String(code || '').trim().toUpperCase();
  const row = (() => { try { return D.db.prepare('SELECT code, offer, truck FROM operations WHERE code=?').get(op); } catch (e) { return null; } })();
  if (!row) return null;
  let exp = [];
  try { exp = D.db.prepare("SELECT code, date, category, amount, method, bearer, details, status, requested_by, decided_by, decided_at, truck FROM expenses WHERE 1=1" + D.noTest('expenses') + " AND operation=? ORDER BY date, id").all(op); } catch (e) { exp = []; }
  let orderExp = [];
  try { orderExp = row.offer ? D.db.prepare('SELECT kind, bearer, amount FROM request_expenses WHERE offer_code=? ORDER BY id').all(row.offer) : []; } catch (e) { orderExp = []; }
  // UJ-EXP-07 (بند ٧٩): المصروف اللي «مين يتحمل» فاضي بياخد المسؤول الافتراضي لنوعه — نفس مصدر expbearer،
  // والتحويل المعتمد بيثبت على الصف وقت الموافقة. فالقراءة هنا ما بتفترضش حاجة من عندها.
  const resolveB = (r) => String((r && r.bearer) || '').trim() || (() => { try { return require('./expbearer').defaultFor(r && r.category); } catch (e) { return ''; } })();
  exp = exp.map((r) => Object.assign({}, r, { bearer: resolveB(r) }));
  const sum = (rows, k) => Math.round(rows.reduce((a, r) => a + (+r[k] || 0), 0) * 100) / 100;
  const approved = exp.filter((r) => String(r.status || '') === 'معتمد');
  const byBearer = {};
  for (const b of BEARERS) byBearer[b] = { total: sum(exp.filter((r) => r.bearer === b), 'amount'), approved: sum(approved.filter((r) => r.bearer === b), 'amount') };
  const byCat = {};
  for (const r of exp) byCat[r.category || '—'] = Math.round(((byCat[r.category || '—'] || 0) + (+r.amount || 0)) * 100) / 100;
  return {
    operation: op, truck: row.truck || null,
    expenses: exp, order_expenses: orderExp,
    totals: { all: sum(exp, 'amount'), approved: sum(approved, 'amount'), pending: sum(exp.filter((r) => r.status === OPEN_STATUS), 'amount'), order: sum(orderExp, 'amount') },
    by_bearer: byBearer, by_category: byCat,
    road_categories: ROAD_CATS, petty_category: cfg().petty,
    rule: 'أي مصروف بيتسجل «بانتظار الاعتماد» — مفيش صرف تلقائي، والمحاسب هو اللي يعتمده.',
  };
}

// ---- UJ-EXP-09-1: المصروف الفعلي مقابل العهدة ----
// البند (٣١ ديسمبر ٢٠٢٦): العهدة والمصروف الفعلي الاتنين متسجلين، ومفيش مكان بيقارنهم — فالرقم موجود
// ومحدش بيشوفه. الدالة دي بتطلع المقارنة من نفس مصادر القراءة (operations + tripExpenses)، من غير أي
// حساب من عندها: العهدة من عمود النقلة، والمصروف من كشف مصاريف النقلة.
function custodyRecon(code) {
  const op = String(code || '').trim().toUpperCase();
  const row = (() => { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(op); } catch (e) { return null; } })();
  if (!row) return null;
  const d = tripExpenses(op) || { totals: {}, by_category: {}, expenses: [] };
  const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
  const r2 = (v) => Math.round(N(v) * 100) / 100;
  // العهدة مصدرها جدول custody (نفس اللي compute بيقرا منه) — مش عمود على النقلة
  let custC = 0, custS = 0, custWait = 0;
  try {
    const rows = D.db.prepare("SELECT side, amount, review, void FROM custody WHERE operation=?").all(op);
    for (const x of rows) {
      const _void = String(x.void || '') === 'نعم';
      const _wait = !_void && String(x.review || '') === 'بانتظار الاعتماد';
      const _no = !_void && String(x.review || '') === 'مرفوضة';
      if (_wait) { custWait++; continue; }
      if (_void || _no) continue;
      const amt = N(x.amount);
      if (x.side !== 'المورد فقط') custC += amt;
      if (x.side !== 'العميل فقط') custS += amt;
    }
  } catch (e) { /* مفيش جدول عهدة = صفر */ }
  const cust = { client: r2(custC), supplier: r2(custS) };
  const custTotal = r2(cust.client + cust.supplier);
  const spent = { all: r2(d.totals.all), approved: r2(d.totals.approved), pending: r2(d.totals.pending) };
  // العهدة بتتصرف من الطرف اللي عليها: مصاريف «على الشركة» هي اللي بتتخصم من العهدة، والباقي على العميل/المورد
  const onCompany = (() => { try { return r2((d.by_bearer && d.by_bearer['على الشركة'] && d.by_bearer['على الشركة'].approved) || 0); } catch (e) { return 0; } })();
  const diff = r2(custTotal - spent.approved);
  const state = custTotal === 0 && spent.approved === 0 ? 'مفيش عهدة ولا مصروف'
    : custTotal === 0 ? 'مصروف من غير عهدة'
    : diff === 0 ? 'مطابق'
    : diff > 0 ? 'باقي عهدة مش مصروفة'
    : 'مصروف أكتر من العهدة';
  return {
    operation: op, truck: row.truck || null, status: row.status || null,
    currency: { client: row.c_cur || null, supplier: row.s_cur || null },
    custody: { client: cust.client, supplier: cust.supplier, total: custTotal, pending_review: custWait },
    spent: { all: spent.all, approved: spent.approved, pending: spent.pending, on_company: onCompany },
    diff, state,
    by_category: d.by_category || {},
    rule: 'العهدة من عمود النقلة · المصروف من كشف مصاريف النقلة (المعتمد بس في الفرق) · مفيش صرف تلقائي.',
  };
}

// ---- كشف مصاريف العربية: شهور (سولار · جنيه · كم · لتر/١٠٠كم) + مصاريف العربية + الفرق عن الشهر السابق ----
function monthFuel(truck, month) {
  try {
    const r = D.db.prepare('SELECT COALESCE(SUM(liters),0) AS liters, COALESCE(SUM(total),0) AS egp, COUNT(*) AS n, MIN(odometer) AS min_odo, MAX(odometer) AS max_odo FROM fuel_fills WHERE truck=? AND substr(date,1,7)=?').get(truck, month) || {};
    const km = (r.max_odo != null && r.min_odo != null) ? Math.round((r.max_odo - r.min_odo) * 10) / 10 : null;
    return { liters: Math.round((+r.liters || 0) * 100) / 100, egp: Math.round((+r.egp || 0) * 100) / 100, fills: r.n || 0, km, l_per_100: (km && km > 0) ? Math.round((r.liters / km * 100) * 10) / 10 : null };
  } catch (e) { return { liters: 0, egp: 0, fills: 0, km: null, l_per_100: null }; }
}

function truckStatement(truck, months) {
  const t = String(truck || '').trim();
  const n = Math.max(1, Math.min(24, +months || 6));
  const now = D.now().slice(0, 7);
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.parse(now + '-01T00:00:00Z')); d.setUTCMonth(d.getUTCMonth() - i);
    const m = d.toISOString().slice(0, 7);
    const fuel = monthFuel(t, m);
    let exp = { total: 0, approved: 0, road: 0, on_truck: 0 };
    try {
      const r = D.db.prepare("SELECT COALESCE(SUM(amount),0) AS total, COALESCE(SUM(CASE WHEN status='معتمد' THEN amount ELSE 0 END),0) AS approved, COALESCE(SUM(CASE WHEN category IN ('كارتة الطريق','بوابات','موازين') THEN amount ELSE 0 END),0) AS road FROM expenses WHERE 1=1" + D.noTest('expenses') + " AND truck=? AND substr(date,1,7)=?").get(t, m) || {};
      exp = { total: Math.round((+r.total || 0) * 100) / 100, approved: Math.round((+r.approved || 0) * 100) / 100, road: Math.round((+r.road || 0) * 100) / 100 };
      // EXPENSES-ON-TRUCK: المصاريف المعتمدة اللي على حساب العربية في الشهر — بتتخصم من نصيبها في التوزيع
      try { const r2_ = D.db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM expenses WHERE truck=? AND status='معتمد' AND trim(COALESCE(bearer,''))='على المورد' AND substr(date,1,7)=?").get(t, m); exp.on_truck = Math.round((+(r2_ && r2_.s) || 0) * 100) / 100; } catch (e) { exp.on_truck = 0; }
    } catch (e) { /* القاعدة القديمة قبل الترقية */ }
    out.push({ month: m, fuel, expenses: exp, on_truck_expenses: exp.on_truck, all_in: Math.round((fuel.egp + exp.total) * 100) / 100 });
  }
  for (let i = 0; i < out.length; i++) {
    const prev = out[i + 1];
    out[i].diff_fuel = prev ? Math.round((out[i].fuel.egp - prev.fuel.egp) * 100) / 100 : null;
    out[i].diff_all = prev ? Math.round((out[i].all_in - prev.all_in) * 100) / 100 : null;
  }
  return { truck: t, months: out, rule: 'الاعتماد للمحاسب — الكشف بيعرض المسجّل والمعتمد، ومابيصرفش.' };
}

// ---- الصلاحيات ----
function isStaff(u) { return !!u && ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'fleet_mgr'].includes(String(u.role || '')); }
function isFinance(u) { return !!u && ['admin', 'executive', 'accountant', 'acc_mgr'].includes(String(u.role || '')); }

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] === 'operations' && p[1] && p[2] === 'expenses' && method === 'GET') {
    const _code = decodeURIComponent(p[1]);
    // PERMS-17 / UJ-DRIVER-12: سواق النقلة بيشوف مصاريف نقلته هو (كان بيسجّل ومش شايف).
    if (!isStaff(u)) {
      const _my = String((u && (u.party || u.driver)) || '').trim();
      let _op = null; try { _op = D.db.prepare('SELECT driver FROM operations WHERE code=?').get(_code); } catch (e) { _op = null; }
      if (!(_my && _op && String(_op.driver || '') === _my)) throw forbid('كشف مصاريف النقلة للتشغيل والحسابات، أو لسواق النقلة');
    }
    const d = tripExpenses(_code); if (!d) throw nf('النقلة غير موجودة');
    return send(res, 200, d), true;
  }
  // UJ-EXP-09-1: مقارنة العهدة بالمصروف الفعلي على النقلة — نفس صلاحيات كشف المصاريف
  if (p[0] === 'operations' && p[1] && p[2] === 'custody-recon' && method === 'GET') {
    const _code = decodeURIComponent(p[1]);
    if (!isStaff(u)) {
      const _my = String((u && (u.party || u.driver)) || '').trim();
      let _op = null; try { _op = D.db.prepare('SELECT driver FROM operations WHERE code=?').get(_code); } catch (e) { _op = null; }
      if (!(_my && _op && String(_op.driver || '') === _my)) throw forbid('مقارنة العهدة بالمصروف للتشغيل والحسابات، أو لسواق النقلة');
    }
    const r = custodyRecon(_code); if (!r) throw nf('النقلة غير موجودة');
    return send(res, 200, r), true;
  }
  if (p[0] === 'trucks' && p[1] && p[2] === 'expenses' && method === 'GET') {
    if (!isFinance(u) && !isStaff(u)) throw forbid('كشف مصاريف العربية للحسابات والتشغيل');
    const months = url && url.searchParams ? url.searchParams.get('months') : null;
    return send(res, 200, truckStatement(decodeURIComponent(p[1]), months)), true;
  }
  if (p[0] === 'expenses' && p[1] && p[2] === 'cap-check' && method === 'GET') {
    if (!u) throw forbid('يتطلب تسجيل الدخول');
    const c = cfg();
    const who = String(u.username || '');
    const day = D.now().slice(0, 10);
    const spent = (() => { try { return +D.db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM expenses WHERE 1=1" + D.noTest('expenses') + " AND category=? AND date=? AND COALESCE(requested_by,'')=? AND COALESCE(status,'')<>'ملغى'").get(c.petty, day, who).s || 0; } catch (e) { return 0; } })();
    return send(res, 200, { category: c.petty, cap: c.cap, spent_today: spent, left: Math.round((c.cap - spent) * 100) / 100 }), true;
  }
  return false;
}

module.exports = { ROAD_CATS, BEARERS, OPEN_STATUS, cfg, validateNew, tripExpenses, truckStatement, monthFuel, custodyRecon, route };
