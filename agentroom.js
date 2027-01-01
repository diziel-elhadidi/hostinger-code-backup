'use strict';
const SK = require('./statuskeys');   // APPROVAL-KEYED-ON-FREE-TEXT (١ يناير ٢٠٢٧): «موافق»/«موافق عليه» = «معتمد»
/* ============================================================================
   agentroom.js — غرفة الوكلاء (بند محمد 2026-12-08 عبر Main)
   ----------------------------------------------------------------------------
   شاشة واحدة لكل وكيل ديزل: حالته، شغله المفتوح، اللي واقف، ومكسبه.
   كل الأرقام من الجداول الحقيقية — صفر أرقام ثابتة في الكود:
     agents, signups, op_agent, agent_owner_links, agent_truck_requests, operations
     + نفس حساب العمولة المستخدم في agent.js (AG.stats).

   API
     GET /api/agent-room        → { at, money, totals, rail, rows }
     GET /api/agent-room/:code  → { at, money, agent }

   الصلاحية: نفس صلاحية شاشة «وكلاء ديزل» (مدير / مالية / بيانات).
   الأرقام المالية (المكسب والمدفوع والرصيد والتليفون) للأدمن والتنفيذي بس.
   ============================================================================ */
const D = require('./db');
const M = require('./meta');
const K = require('./compute');
const EX = require('./extras');
const AG = require('./agent');

const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const ON = 'نشط';
const SUP = ['مورد', 'مالك فرد'];
const canSee = (u) => EX.isMgr(u) || M.FINANCE.includes(u.role) || u.role === 'data';
const moneySee = (u) => u.role === 'admin' || u.role === 'executive';
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const ageDays = (v) => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : null; };
const day = (v) => String(v || '').slice(0, 10);
const safe = (sql) => { try { return D.db.prepare(sql).all(); } catch (e) { return []; } };

// كل ما هو متوقف في انتظار تصرف، مجمّع لكل وكيل
function queues() {
  const by = (rows) => { const m = new Map(); for (const r of rows) { const k = String(r.agent || ''); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
  // النسبة على النقلة (op_agent) والمركبة التي يديرها الوكيل (truck_agents مفعّلة) — نفس منطق links.js
  const op = new Map(); for (const r of safe('SELECT operation,agent,pct,status FROM op_agent')) op.set(String(r.operation), r);
  // 2026-12-15 (قرار محمد): عمولة الوكيل تُحسب على اتحاد الجدولين — truck_agents active + truck_agent_links نشط
  const truck = new Map();
  for (const r of safe("SELECT truck,agent_party AS agent FROM truck_agent_links WHERE status IN ('نشط','active') ORDER BY id DESC")) if (!truck.has(String(r.truck))) truck.set(String(r.truck), r.agent);
  for (const r of safe("SELECT truck,agent FROM truck_agents WHERE status='active' ORDER BY id DESC")) if (!truck.has(String(r.truck))) truck.set(String(r.truck), r.agent);
  return {
    op, truck,
    signups: by(safe("SELECT agent,id,kind,name,created_at FROM signups WHERE 1=1" + D.noTest('signups') + " AND agent IS NOT NULL AND status='بانتظار المراجعة' ORDER BY id DESC")),
    links: by(safe("SELECT agent,id,party,created_at FROM agent_owner_links WHERE status='pending' ORDER BY id DESC")),
    opag: by(safe("SELECT agent,operation,pct,created_at FROM op_agent WHERE status='pending' ORDER BY id DESC")),
    treq: by(safe("SELECT agent,id,truck,created_at FROM agent_truck_requests WHERE status='pending' ORDER BY id DESC")),
  };
}

function rowOf(c, a, Q, money) {
  const st = AG.stats(c, a);
  // 2026-12-15: من جداول الربط لا من العمود النصي
  const _LK = require('./links');
  const dset = _LK.agentDriverSet(a.code);
  const pset = new Set(c.R.parties.filter((x) => _LK.agentPartySet(a.code).has(String(x.code)) && SUP.includes(x.type)).map((x) => x.code));

  // من يلزمه هذا العمل: نسبة على النقلة، أو مركبة يديرها، أو سائق/مورد من المسجَّلين لديه
  const via = (o) => {
    const r = Q.op.get(String(o.code));
    if (r && r.agent === a.code) return 'نسبة على النقلة';
    const ta = o.truck ? Q.truck.get(String(o.truck)) : null;
    if (ta === a.code) return 'عربية بيديرها';
    if (dset.has(o.driver)) return 'سواق من مسجّليه';
    if (pset.has(o.supplier)) return 'مورد من مسجّليه';
    return null;
  };
  const open = c.R.operations
    .map((o) => ({ o, why: via(o) }))
    .filter((x) => x.why && ACTIVE.includes(String(x.o.status || '')))
    .sort((x, y) => String(y.o.start_date || '').localeCompare(String(x.o.start_date || '')) || y.o.id - x.o.id)
    .map((x) => ({ code: x.o.code, date: x.o.start_date || '', from: x.o.from_place || '', to: x.o.to_place || '', status: x.o.status || '', driver: x.o.driver_name || x.o.driver || '', plate: x.o.plate || '', via: x.why }));

  // نسبة الوكيل على نقلاته (op_agent) — القيمة من سعر المورد بالجنيه بس، زي links.js
  let mDue = 0, mOps = 0, mPend = 0;
  for (const o of c.R.operations) {
    const r = Q.op.get(String(o.code)); if (!r || r.agent !== a.code) continue;
    if (String(o.status || '') === 'ملغاة') continue;
    if (r.status === 'pending') mPend++;
    const price = o.supplier_price != null && o.s_cur === M.BASE_CUR ? +o.supplier_price : null;
    if (price != null) { mDue += price * (+r.pct || 0) / 100; mOps++; }
  }

  const stop = [];
  for (const s of (Q.signups.get(a.code) || [])) stop.push({ kind: 'تسجيل مستني المراجعة', code: 'SG-' + s.id, label: (s.kind === 'driver' ? 'سواق' : 'مورد / مالك') + ': ' + (s.name || ''), at: s.created_at, days: ageDays(s.created_at) });
  for (const s of (Q.links.get(a.code) || [])) stop.push({ kind: 'طلب ربط مستني رد المالك', code: 'LK-' + s.id, label: 'ربط مع ' + (s.party || ''), at: s.created_at, days: ageDays(s.created_at) });
  for (const s of (Q.opag.get(a.code) || [])) stop.push({ kind: 'عمولة نقلة مستنية قرار', code: s.operation, label: 'نسبة ' + (+s.pct || 0) + '%', at: s.created_at, days: ageDays(s.created_at) });
  for (const s of (Q.treq.get(a.code) || [])) stop.push({ kind: 'طلب تسجيل عربية مستني المراجعة', code: 'TR-' + s.id, label: s.truck || '', at: s.created_at, days: ageDays(s.created_at) });
  for (const r of st.recruits.filter((x) => x.approval && !SK.isApproved(x.approval))) stop.push({ kind: 'مسجّل مستني الاعتماد', code: r.code, label: r.kind + ': ' + r.name, at: r.since, days: ageDays(r.since) });
  stop.sort((x, y) => (y.days || 0) - (x.days || 0));

  const state = a.status !== ON ? 'off' : stop.length ? 'wait' : open.length ? 'on' : 'idle';
  const last = [...st.trips.map((t) => day(t.date)), ...st.recruits.map((r) => day(r.since)), ...stop.map((s) => day(s.at))].filter(Boolean).sort().pop() || '';

  return {
    code: a.code, name: a.name, status: a.status, state,
    phone: money ? (a.phone || '') : '', area: a.area || '', track: a.track || '', join_date: a.join_date || '',
    pct: +a.trip_pct || 0, reg_fee: +a.reg_fee || 0, last,
    open: { count: open.length, trips: open.slice(0, 12) },
    stopped: { count: stop.length, items: stop.slice(0, 20) },
    earn: money ? {
      reg_earned: st.sum.reg_earned, trip_earned: st.sum.trip_earned, earned: st.sum.earned, paid: st.sum.paid, balance: st.sum.balance,
      margin_due: r2(mDue), margin_ops: mOps, margin_pending: mPend,
      total_due: r2(st.sum.balance + mDue),
      month_trips: st.sum.month_trips, month_commission: st.sum.month_commission,
      recruits: st.sum.recruits, activated: st.sum.activated, trips: st.sum.trips,
    } : null,
  };
}

async function route(ctx) {
  const { res, p, method, u, send, forbid, nf } = ctx;
  if (p[0] !== 'agent-room') return false;
  if (method !== 'GET') throw forbid('غرفة الوكلاء للقراءة فقط');
  if (!canSee(u)) throw forbid('غرفة الوكلاء للإدارة والحسابات');
  const money = moneySee(u);
  const c = K.computeAll();
  const Q = queues();
  const rows = D.db.prepare('SELECT * FROM agents ORDER BY CAST(substr(code,4) AS INTEGER)').all().map((a) => rowOf(c, a, Q, money));

  if (p[1]) {
    const one = rows.find((r) => r.code.toUpperCase() === String(p[1]).toUpperCase());
    if (!one) throw nf('الوكيل غير موجود');
    return send(res, 200, { at: D.now(), money, agent: one }), true;
  }

  const sum = (k) => r2(rows.reduce((t, r) => t + (r.earn ? +r.earn[k] || 0 : 0), 0));
  let pendingAgentSignups = 0;
  try { pendingAgentSignups = D.db.prepare("SELECT COUNT(*) c FROM signups WHERE 1=1" + D.noTest('signups') + " AND kind='agent' AND status='بانتظار المراجعة'").get().c; } catch (e) { pendingAgentSignups = 0; }
  const totals = {
    agents: rows.length,
    pending_agent_signups: pendingAgentSignups,
    on: rows.filter((r) => r.status === ON).length,
    off: rows.filter((r) => r.status !== ON).length,
    working: rows.filter((r) => r.state === 'on').length,
    waiting: rows.filter((r) => r.state === 'wait').length,
    idle: rows.filter((r) => r.state === 'idle').length,
    open_trips: rows.reduce((t, r) => t + r.open.count, 0),
    stopped: rows.reduce((t, r) => t + r.stopped.count, 0),
    earned: money ? sum('earned') : null,
    paid: money ? sum('paid') : null,
    balance: money ? sum('balance') : null,
    margin_due: money ? sum('margin_due') : null,
    total_due: money ? sum('total_due') : null,
  };
  const rail = rows.map((r) => ({ code: r.code, name: r.name, area: r.area, state: r.state, status: r.status, open: r.open.count, stopped: r.stopped.count, earned: r.earn ? r.earn.earned : null, margin: r.earn ? r.earn.margin_due : null, due: r.earn ? r.earn.total_due : null, balance: r.earn ? r.earn.balance : null }));
  return send(res, 200, { at: D.now(), money, totals, rail, rows }), true;
}

module.exports = { route };
