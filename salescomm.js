'use strict';
// BR-04 (قرار محمد ٣٠/١٢/٢٠٢٦): عمولة المبيعات ٠٫٢٥٪ من قيمة النقلة لصاحب sales_emp.
// الأساس الافتراضي = سعر العميل للشاحنة (operations.price) — بيتغير برقم واحد لو محمد قال غير كده.
// ملاحظة: النقلات الملغاة مستثناة. العمولة بتتحسب للعرض (read-only) لحد ما يبقى فيه ترحيل محاسبي معتمد.
const D = require('./db');
// PCT-ONE-UNIT: الرقم ده **نسبة** (٠٫٢٥٪) زي ما بيتخزن في الإعداد، والتحويل للكسر من pct.js وحده.
const DEFAULT_PCT = 0.25;
const P = require('./pct');
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
function pct() { try { const s = D.getSettings() || {}; const v = Number(s.sales_commission_pct); return Number.isFinite(v) && v >= 0 ? v : DEFAULT_PCT; } catch (e) { return DEFAULT_PCT; } }

function forMonth(month) {
  const mm = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : new Date().toISOString().slice(0, 7);
  const p = pct();
  let rows = [];
  try {
    rows = D.db.prepare(
      "SELECT o.code AS op, o.price AS price, o.start_date AS d, f.sales_emp AS emp, f.client AS client " +
      "FROM operations o JOIN offers f ON f.code = o.offer " +
      "WHERE substr(o.start_date,1,7)=? AND COALESCE(o.status,'') <> 'ملغاة'"
    ).all(mm);
  } catch (e) { rows = []; }
  const by = {};
  for (const r of rows) {
    const emp = String(r.emp || '').trim(); if (!emp) continue;
    const base = Number(r.price || 0);
    const amt = r2(base * P.fracFromPct(p));
    if (!by[emp]) by[emp] = { emp, trips: 0, base: 0, commission: 0 };
    by[emp].trips += 1; by[emp].base = r2(by[emp].base + base); by[emp].commission = r2(by[emp].commission + amt);
  }
  const list = Object.values(by).sort((a, b) => b.commission - a.commission);
  return { month: mm, pct: p, base_field: 'operations.price', rows: list,
    totals: { trips: list.reduce((s, x) => s + x.trips, 0), base: r2(list.reduce((s, x) => s + x.base, 0)), commission: r2(list.reduce((s, x) => s + x.commission, 0)) } };
}

async function route(ctx) {
  const { p, method, u, send, forbid } = ctx;
  if (!p || p[0] !== 'sales-comm') return false;
  if (method !== 'GET') throw (ctx.nf ? ctx.nf() : Object.assign(new Error('غير موجود'), { status: 404 }));
  const READ = ['admin', 'executive', 'sales', 'sales_mgr', 'accountant', 'fin_mgr', 'reviewer', 'ops_mgr'];
  if (!u || !READ.includes(String(u.role || ''))) throw forbid('عمولة المبيعات للإدارة والمبيعات والمالية بس');
  const month = (ctx.url && ctx.url.searchParams.get('month')) || '';
  return send(ctx.res, 200, forMonth(month)), true;
}

module.exports = { route, forMonth, pct, DEFAULT_PCT };
