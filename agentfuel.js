'use strict';
// agentfuel.js — UJ-RP-12: تقرير «الوكيل والوقود».
//   قبل كده: مفيش تقرير بيجمع الوكيل مع الوقود — fuel.js بيعمل كشف وقود للعربية/المورد بس،
//   و#/reports مفيهاش البطاقة. هنا التقرير بيجمع الاتنين: لكل وكيل عدد نقلاته + وقود عربياته (لتر وجنيه).
//   قراءة بس: مفيش أي تعديل على نقلة أو تعبئة، ومفيش أي أثر مالي.
//
// نسبة الوقود للوكيل: تعبئة مربوطة برحلة → وكيل الرحلة (op_agent، ولو مفيش، وكيل العربية الشغّال).
// تعبئة من غير رحلة → وكيل العربية المسجّل على العربية. أي حاجة مش لاقية وكيل بتتجمع في «بدون وكيل»
// وبتظهر في التقرير بدل ما تختفي — عشان الإجمالي يطابق كشف الوقود بالجنيه.

const UNASSIGNED = 'بدون وكيل';

// وكيل الرحلة: op_agent (أي حالة ما عدا rejected) ثم وكيل العربية
function agentResolver(opAgents, trucks) {
  const byOp = new Map();
  for (const a of opAgents || []) {
    if (!a || !a.operation) continue;
    if (String(a.status || '') === 'rejected') continue;
    const k = String(a.operation);
    if (!byOp.has(k) || String(a.status || '') === 'accepted') byOp.set(k, a.agent || null);
  }
  const truckAgent = new Map();
  for (const t of trucks || []) if (t && t.code) truckAgent.set(String(t.code), t.agent || null);
  return (opCode, truckCode) => {
    const direct = opCode ? byOp.get(String(opCode)) : null;
    if (direct) return String(direct);
    const t = truckCode ? truckAgent.get(String(truckCode)) : null;
    return t ? String(t) : null;
  };
}

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// build({ ops, fills, opAgents, trucks, agents, from, to }) — دالة نقية، بتتست لوحدها
function build(input) {
  const o = input || {};
  const from = String(o.from || '').slice(0, 10);
  const to = String(o.to || '').slice(0, 10);
  const inRange = (d) => { const s = String(d || '').slice(0, 10); if (!s) return false; if (from && s < from) return false; if (to && s > to) return false; return true; };
  const resolve = agentResolver(o.opAgents, o.trucks);
  const names = new Map();
  for (const a of o.agents || []) if (a && a.code) names.set(String(a.code), a.name || a.name_ar || String(a.code));

  const row = (key) => ({ agent: key, name: names.get(key) || (key === UNASSIGNED ? UNASSIGNED : key), trips: 0, trucks: new Set(), liters: 0, egp: 0, fills: 0 });

  const opsByAgent = new Map();
  const liveOps = new Map();
  for (const op of o.ops || []) {
    if (!op || !op.code) continue;
    if (String(op.status || '') === 'ملغاة') continue;
    if (!inRange(op.start_date || op.delivery_date)) continue;
    const ag = resolve(op.code, op.truck) || UNASSIGNED;
    liveOps.set(String(op.code), ag);
    if (!opsByAgent.has(ag)) opsByAgent.set(ag, row(ag));
    const r = opsByAgent.get(ag);
    r.trips += 1;
    if (op.truck) r.trucks.add(String(op.truck));
  }

  const fuelByAgent = new Map();
  for (const f of o.fills || []) {
    if (!f || !inRange(f.date)) continue;
    let ag = null;
    if (f.operation && liveOps.has(String(f.operation))) ag = liveOps.get(String(f.operation));
    else ag = resolve(f.operation, f.truck) || UNASSIGNED;
    if (!fuelByAgent.has(ag)) fuelByAgent.set(ag, row(ag));
    const r = fuelByAgent.get(ag);
    r.fills += 1;
    r.liters += Number(f.liters) || 0;
    r.egp += Number(f.total) || 0;
    if (f.truck) r.trucks.add(String(f.truck));
  }

  const keys = new Set([...opsByAgent.keys(), ...fuelByAgent.keys()]);
  const rows = [];
  for (const k of keys) {
    const a = opsByAgent.get(k), b = fuelByAgent.get(k);
    const base = a || b;
    const trips = a ? a.trips : 0, liters = b ? r2(b.liters) : 0, egp = b ? r2(b.egp) : 0;
    const trucks = new Set([...(a ? a.trucks : []), ...(b ? b.trucks : [])]);
    rows.push({
      agent: k, name: base.name, trips, fills: b ? b.fills : 0,
      trucks: trucks.size, liters, egp,
      liters_per_trip: trips > 0 ? r2(liters / trips) : null,
      egp_per_trip: trips > 0 ? r2(egp / trips) : null,
    });
  }
  rows.sort((x, y) => (y.egp - x.egp) || (y.trips - x.trips) || String(x.name).localeCompare(String(y.name), 'ar'));
  const sum = (k) => r2(rows.reduce((s, r) => s + (Number(r[k]) || 0), 0));
  return {
    from: from || null, to: to || null,
    agents: rows.filter(r => r.agent !== UNASSIGNED).length,
    rows,
    totals: { trips: rows.reduce((s, r) => s + r.trips, 0), liters: sum('liters'), egp: sum('egp'), fills: rows.reduce((s, r) => s + r.fills, 0) },
    unassigned: rows.filter(r => r.agent === UNASSIGNED).reduce((s, r) => ({ liters: r2(s.liters + r.liters), egp: r2(s.egp + r.egp), fills: s.fills + r.fills }), { liters: 0, egp: 0, fills: 0 }),
  };
}

function gather(D, from, to) {
  const q = (sql, ...a) => { try { return D.db.prepare(sql).all(...a); } catch (e) { return []; } };
  const ops = q("SELECT code, start_date, delivery_date, status, truck FROM operations");
  const fills = q("SELECT date, truck, operation, liters, total FROM fuel_fills");
  // 2026-12-27 (APPLY-DELTA): فلوس الوقود من حركات المحفظة. المبلغ بيتوزّع على تعبئات العربية
  // بنسبة اللترات (التوزيع قرار عرض، والإجمالي بيفضل مطابق للمحفظة).
  try {
    const WL = require('./fuel');
    const byTruck = new Map();
    for (const f of fills) { const t = String(f.truck || ''); const g = byTruck.get(t) || { l: 0, rows: [] }; g.l += Number(f.liters) || 0; g.rows.push(f); byTruck.set(t, g); }
    for (const [t, g] of byTruck) {
      const egp = WL.walletEgp(t || null, from, to);
      for (const f of g.rows) f.total = (egp == null || !(g.l > 0)) ? 0 : (egp * ((Number(f.liters) || 0) / g.l));
    }
  } catch (e) { console.error('[agentfuel] فلوس الوقود من المحفظة مش متاحة: ' + ((e && e.message) || e)); }
  const opAgents = q("SELECT operation, agent, status FROM op_agent");
  const trucks = q("SELECT code, agent FROM trucks");
  const agents = q("SELECT code, name, name_ar FROM agents");
  return build({ ops, fills, opAgents, trucks, agents, from, to });
}

function monthBounds(month) {
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : new Date().toISOString().slice(0, 7);
  const d = new Date(Date.parse(m + '-01T00:00:00Z')); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0);
  return { from: m + '-01', to: d.toISOString().slice(0, 10), month: m };
}

async function route({ res, p, method, u, send, forbid, nf, url }) {
  if (!p || p[0] !== 'reports' || p[1] !== 'agent-fuel') return false;
  const SEE = ['admin', 'executive', 'operations', 'ops_mgr', 'fleet_mgr', 'accountant', 'acc_mgr', 'fin_mgr', 'reports', 'data'];
  if (!u || !SEE.includes(u.role)) throw forbid('تقرير الوكيل والوقود للمكتب والحسابات والإدارة');
  if (method !== 'GET') throw nf();
  const D = require('./db');
  let q = {}; try { q = Object.fromEntries(new URL(String(url || ''), 'http://x').searchParams); } catch (e) { q = {}; }
  const b = q.from || q.to ? { from: String(q.from || '1970-01-01').slice(0, 10), to: String(q.to || '2999-12-31').slice(0, 10), month: null } : monthBounds(q.month);
  const out = gather(D, b.from, b.to);
  return send(res, 200, Object.assign({ month: b.month, from: b.from, to: b.to }, out)), true;
}

module.exports = { build, gather, route, monthBounds, UNASSIGNED };
