'use strict';
// agenttargets.js — بند ٢٠٣ (FM-41): أهداف وعمولات وإحالات شبكة الوكلاء.
// لكل وكيل ولكل شهر: هدف عدد نقلات + هدف قيمة + نسبة عمولة. النظام بيحسب المحقَّق من الشغل الفعلي
// (النقلات اللي الوكيل مسجّلها واللي عدّت التسليم)، ونسبة الإنجاز، والعمولة المستحقة — **حساب وعرض بس**،
// مفيش أي صرف ولا قيد مالي تلقائي: الصرف بيمر على مسار المدفوعات المعتاد بقرار الحسابات.
// الإحالات: عدد السائقين والأطراف اللي دخلوا بكود الوكيل (drivers.agent / parties.agent) — نفس مصدر agent.js.
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS agent_targets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_code TEXT NOT NULL,
  period TEXT NOT NULL,              -- YYYY-MM
  target_ops INTEGER NOT NULL DEFAULT 0,
  target_value REAL NOT NULL DEFAULT 0,
  commission_pct REAL NOT NULL DEFAULT 0,   -- نسبة من قيمة النقلات المحققة
  note TEXT,
  set_by TEXT, set_at TEXT,
  UNIQUE(agent_code, period)
)`);

const N = (x) => (x == null || x === '' ? 0 : Number(x) || 0);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthOf = (d) => String(d || '').slice(0, 7);
const thisPeriod = () => { try { return monthOf(require('./dzday').today()); } catch (e) { return new Date().toISOString().slice(0, 7); } };

// ضبط هدف وكيل لشهر (الإدارة العليا/مدير المبيعات)
function setTarget({ agentCode, period, targetOps, targetValue, commissionPct, note, user }) {
  const code = String(agentCode || '').trim();
  const per = String(period || '').trim();
  if (!code) { const e = new Error('كود الوكيل مطلوب'); e.status = 400; throw e; }
  if (!PERIOD_RE.test(per)) { const e = new Error('الشهر لازم يكون بالشكل YYYY-MM'); e.status = 400; throw e; }
  const agent = D.db.prepare('SELECT code,name FROM agents WHERE code=?').get(code);
  if (!agent) { const e = new Error('الوكيل غير موجود'); e.status = 404; throw e; }
  const ops = Math.max(0, Math.trunc(N(targetOps)));
  const val = Math.max(0, r2(N(targetValue)));
  const pct = Math.max(0, Math.min(100, N(commissionPct)));
  if (pct > 50) { const e = new Error('نسبة العمولة فوق ٥٠٪ مش منطقية — راجع الرقم'); e.status = 400; throw e; }
  const at = new Date().toISOString(), by = String((user && (user.name || user.username)) || 'system');
  D.db.prepare(`INSERT INTO agent_targets(agent_code,period,target_ops,target_value,commission_pct,note,set_by,set_at)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(agent_code,period) DO UPDATE SET target_ops=excluded.target_ops,target_value=excluded.target_value,commission_pct=excluded.commission_pct,note=excluded.note,set_by=excluded.set_by,set_at=excluded.set_at`)
    .run(code, per, ops, val, pct, String(note || '').slice(0, 200) || null, by, at);
  try { D.audit((user && user.username) || 'system', 'agent_target_set', 'agents', code, { period: per, target_ops: ops, target_value: val, commission_pct: pct }); } catch (e) {}
  return { ok: true, agent_code: code, period: per, target_ops: ops, target_value: val, commission_pct: pct, by, at };
}

// حساب التقدّم لكل وكيل في شهر (قراءة فقط)
function progress(period) {
  const per = PERIOD_RE.test(String(period || '')) ? String(period) : thisPeriod();
  let c = null; try { c = require('./compute').computeAll(); } catch (e) { c = null; }
  const R = (c && c.R) || {};
  const agents = (R.agents && R.agents.length ? R.agents : D.db.prepare('SELECT code,name,status FROM agents').all()) || [];
  const targets = new Map(D.db.prepare('SELECT * FROM agent_targets WHERE period=?').all(per).map((t) => [t.agent_code, t]));
  const out = [];
  for (const a of agents) {
    if (!a || !a.code) continue;
    const code = a.code;
    const t = targets.get(code) || null;
    // علاقة الوكيل من جداول الربط (كود بكود) — نفس مصدر agent.js: وكيل ← عربيات ← ملاك/سواقين
    let dset = new Set(), pset = new Set();
    try { const LK = require('./links'); dset = LK.agentDriverSet(code); pset = LK.agentPartySet(code); } catch (e) {}
    const mine = (o) => dset.has(String(o.driver || '')) || pset.has(String(o.supplier || ''));
    const ops = (R.operations || []).filter((o) => o && mine(o) && String(o.status || '') !== 'ملغاة' && !o.is_test && (o._fin || ['تم التسليم', 'مقفلة مالياً'].includes(String(o.status || ''))) && monthOf(o.delivery_date || o.start_date) === per);
    const achievedOps = ops.length;
    const achievedValue = r2(ops.reduce((s, o) => s + N(o.client_price), 0));
    const pct = t ? N(t.commission_pct) : 0;
    const commission = r2(achievedValue * pct / 100);
    const recruitDrivers = (R.drivers || []).filter((d) => d && dset.has(String(d.code || '')) && !d.is_test).length;
    const recruitParties = (R.parties || []).filter((p) => p && pset.has(String(p.code || '')) && !p.is_test).length;
    out.push({
      agent_code: code, agent_name: a.name || '',
      period: per,
      target_ops: t ? N(t.target_ops) : 0, target_value: t ? r2(N(t.target_value)) : 0, commission_pct: pct,
      achieved_ops: achievedOps, achieved_value: achievedValue, commission_due: commission,
      ops_pct: t && N(t.target_ops) > 0 ? Math.round(achievedOps / N(t.target_ops) * 1000) / 10 : null,
      value_pct: t && N(t.target_value) > 0 ? Math.round(achievedValue / N(t.target_value) * 1000) / 10 : null,
      referrals: { drivers: recruitDrivers, parties: recruitParties },
      has_target: !!t,
    });
  }
  return out.sort((x, y) => (y.value_pct == null ? -1 : y.value_pct) - (x.value_pct == null ? -1 : x.value_pct));
}

async function route({ req, res, p, method, u, send, readBody, forbid, bad, nf }) {
  if (p[0] !== 'agent-targets') return false;
  const role = String((u && u.role) || '');
  const canSet = ['admin', 'executive', 'sales_mgr'].includes(role);
  const canSee = canSet || ['sales', 'accountant', 'acc_mgr', 'fin_mgr'].includes(role);
  if (method === 'GET') {
    if (!canSee) throw forbid('أهداف الوكلاء للإدارة والمبيعات والحسابات.');
    const per = String((new URL(req.url, 'https://x')).searchParams.get('period') || '');
    const rows = progress(per);
    send(res, 200, { period: PERIOD_RE.test(per) ? per : thisPeriod(), count: rows.length, rows });
    return true;
  }
  if (method === 'POST') {
    if (!canSet) throw forbid('ضبط أهداف الوكلاء لمدير النظام أو التنفيذي أو مدير المبيعات.');
    const b = await readBody(req);
    send(res, 200, setTarget({ agentCode: b.agent_code, period: b.period, targetOps: b.target_ops, targetValue: b.target_value, commissionPct: b.commission_pct, note: b.note, user: u }));
    return true;
  }
  throw nf();
}

module.exports = { setTarget, progress, route, thisPeriod, PERIOD_RE };
