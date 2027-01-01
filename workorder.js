'use strict';
const SK = require('./statuskeys');   // STATUS-KEYED-ON-CODE (١ يناير ٢٠٢٧): المقارنة على معنى الحالة مش رسم حروفها
// حساب أمر الشغل: فاتورة العميل على الأمر كله (النقلات الفعلية + الشاحنات التي لم تُنفَّذ بعد) والمحصّل والمتبقي،
// وحساب كل مورد على نقلات الأمر (فاتورته، المدفوع مقدم أو تحت الحساب، والمتبقي).
// والتقرير المصغّر للإدارة فقط (مدير النظام والمدير التنفيذي): إيراد ومصروف الأمر لوحده، والنتيجة مكسب ولا خسارة.
//   GET /api/workorders/:code
const M = require('./meta'); const K = require('./compute'); const SC = require('./scope');
const PS = require('./permscope');   // PERMS-17 / OUT-WO-01: صاحب العربية والوكيل على أوامر شغلهم
const { N, round2, blank } = K;
const sum = (a, f) => round2(a.reduce((s, x) => s + N(f(x)), 0));

function summary(code, u) {
  const c = K.computeAll(); const f = c.maps.off.get(code); if (!f) return null; const cur = f.currency;
  const ops = c.R.operations.filter(o => o.offer === code); const due = ops.filter(o => o._due); const codes = new Set(ops.map(o => o.code));
  const led = c.R.ledger.filter(r => !r._void && (codes.has(r.operation) || (!r.operation && r.offer === code)));
  const need = N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1; const price = N(f.price) > 0 ? N(f.price) : null;
  // ---- العميل ----
  const ct = due.filter(o => !blank(o.c_rate) && o.c_cur === cur);
  const cPaid = led.filter(r => M.PAY_C.includes(r.type) && r.party === f.client && r.cur === cur);
  const client = { name: f.client_name, code: f.client, cur, trucks: need, left: f.wo_left, price,
    trips_gross: sum(ct, o => N(o.client_price) + N(o.c_vat_amt)), deductions: sum(ct, o => o._cded), trips_inv: sum(ct, o => o.cinv), wo_inv: N(f.wo_inv),
    collected: sum(cPaid, r => r.payment), moves: cPaid.map(r => ({ code: r.code, date: r.date, type: r.type, amount: r.payment, operation: r.operation || null, method: r.method || '' })) };
  client.total = round2(client.trips_inv + client.wo_inv); client.remaining = round2(client.total - client.collected);
  // ---- الموردين: كل مورد على نقلاته في الأمر ----
  const sp = new Map();
  for (const o of due) { if (!o.supplier || blank(o.s_rate)) continue; const x = sp.get(o.supplier) || sp.set(o.supplier, { code: o.supplier, name: o.supplier_name, cur: o.s_cur, trips: 0, invoice: 0, approved: 0, pending: 0, custody: 0 }).get(o.supplier);
    x.trips++; x.invoice = round2(x.invoice + N(o.sinv)); x.custody = round2(x.custody + N(o.s_custody)); if (o._spay) x.approved = round2(x.approved + N(o.sinv)); else x.pending = round2(x.pending + N(o.sinv)); }
  for (const x of sp.values()) { const pd = led.filter(r => M.PAY_S.includes(r.type) && r.party === x.code && r.cur === x.cur); x.paid = sum(pd, r => r.payment); x.remaining = round2(x.invoice - x.paid);
    x.state = x.pending && x.approved ? 'جزء معتمد للصرف وجزء تحت التسوية' : x.pending ? 'تحت التسوية' : 'معتمد للصرف'; }
  const out = { code: f.code, date: f.date, client_name: f.client_name, route: [f.from_place, f.to_place].filter(Boolean).join(' ← '), client, suppliers: [...sp.values()] };
  // ---- التقرير المصغّر: للإدارة فقط ----
  if (SC.top(u)) out.pnl = pnl(c, f, due, led, price);
  return out;
}

// إيراد ومصروف أمر الشغل: الفعلي من النقلات المنفذة، والمتوقع للشاحنات التي لم تُنفَّذ بعد (بسعر العرض وتكلفة المورد المتوقعة)
function pnl(c, f, due, led, price) {
  const cur = f.currency; const same = due.filter(o => o.c_cur === cur && o.s_cur === cur && !blank(o.c_rate) && !blank(o.s_rate));   // الفعلي: النقلات المتسعّرة للعميل والمورد بنفس العملة
  const open = due.filter(o => !same.includes(o) && o.c_cur === cur);                                                            //   const open = due.filter(o => !same.includes(o) && o.c_cur === cur);                                                            // نقلات ناقصها سعر بعد: تدخل المتوقع
  let agentOf = () => 0; try { const AG = require('./agent'); const pctOf = (code) => { const a = code && AG.activeAgent(code); return a ? N(a.trip_pct) : 0; };
    agentOf = (o) => { if (!K.FIN_OP.has(o.status) || o.supplier_price == null || o.s_cur !== M.BASE_CUR) return 0; const d = c.maps.drv.get(o.driver), p = c.maps.par.get(o.supplier); const pct = pctOf(d && d.agent) || pctOf(p && p.agent); return round2(N(o.supplier_price) * pct / 100); }; } catch {}   // عمولة وكيل ديزل على نقلات السائقين والموردين الذين سجلهم
  const revenue = sum(same, o => o.client_price), supplier = sum(same, o => o.supplier_price), other = sum(same, o => o.other_costs), agent = sum(same, agentOf);
  const left = f.wo_left; const ec = f.exp_cost != null && f.s_currency === cur ? N(f.exp_cost) : 0;
  const expRev = round2((price != null ? left * price : 0) + sum(open, o => o.client_price != null ? o.client_price : N(price))), expCost = round2((left + open.length) * ec);
  const actual = round2(revenue - supplier - other - agent), expected = round2(actual + expRev - expCost);
  const inC = sum(led.filter(r => M.PAY_C.includes(r.type) && r.cur === cur && !r._wht), r => r.payment), outS = sum(led.filter(r => r.type === 'سداد لمورد' && r.cur === cur), r => r.payment);
  return { cur, trips: same.length, revenue, supplier, other, agent, cost: round2(supplier + other + agent), profit: actual, pct: revenue ? actual / revenue : null, result: actual > 0 ? 'مكسب' : actual < 0 ? 'خسارة' : 'تعادل',
    left, open: open.length, exp_revenue: expRev, exp_cost: expCost, exp_src: left + open.length ? f.exp_src || '' : '', expected, exp_result: expected > 0 ? 'مكسب' : expected < 0 ? 'خسارة' : 'تعادل',
    cash_in: inC, cash_out: outS, cash: round2(inC - outS - other),
    lines: same.map(o => ({ code: o.code, plate: o.plate || '', status: o.status, revenue: N(o.client_price), cost: round2(N(o.supplier_price) + N(o.other_costs) + agentOf(o)), profit: round2(N(o.client_price) - N(o.supplier_price) - N(o.other_costs) - agentOf(o)) })) };
}

async function route({ res, p, method, u, send, forbid, nf }) {
  if (p[0] === 'workorders' && !p[1] && method === 'GET') {   // 2026-12-11: قايمة أوامر الشغل — المسار المجرد كان 404
    const E0 = M.entities; if (!E0.offers.read.includes(u.role) && !PS.isSideAccount(u)) throw forbid('قايمة أوامر الشغل للإدارة والحسابات والمبيعات، أو لصاحب الأمر');
    const comp = require('./compute').computeAll();
    const rows = (comp.R.offers || []).filter(o => SK.keyOf(o.status) === 'approved' && (SC.top(u) || SC.seeCode('offers', o.code, u))).map(o => { try { return summary(o.code, u); } catch (e) { return null; } }).filter(Boolean);
    return send(res, 200, { rows }), true;
  }
  if (p[0] !== 'workorders' || !p[1] || method !== 'GET') return false;
  const E = M.entities; const side = PS.isSideAccount(u);
  if (!(E.offers.read.includes(u.role) || side) || !(M.FINANCE.includes(u.role) || u.role === 'sales' || side)) throw forbid('حساب أمر الشغل للإدارة والحسابات والمبيعات، أو لصاحب الأمر');
  const r = summary(decodeURIComponent(p[1]), u); if (!r) throw nf('أمر الشغل غير موجود');
  if (!SC.top(u) && !SC.seeCode('offers', r.code, u)) throw forbid();
  return send(res, 200, r), true;
}
module.exports = { route, summary };
