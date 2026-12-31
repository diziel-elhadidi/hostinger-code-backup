'use strict';
// agenttargets.js — بند ٢٠٣ (FM-41): أهداف الوكلاء · المكافأة فوق الهدف · الإحالات.
// القاعدة: **حساب وعرض بس** — مفيش أي صرف تلقائي. المكافأة المستحقة رقم محسوب، والصرف بيمر على مسار المدفوعات.
// الصلاحية المالية: scope.moneyBoss (أدمن، أو محاسب مسؤول) — مش أي دور.
const D = require('./db');
const S = require('./scope');

let READY = false;
function ensure() {
  if (READY) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_targets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent TEXT NOT NULL, period TEXT NOT NULL,
    target_value REAL NOT NULL DEFAULT 0, bonus_pct REAL NOT NULL DEFAULT 0,
    note TEXT, set_by TEXT, set_at TEXT,
    UNIQUE(agent, period))`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_referrals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent TEXT NOT NULL, kind TEXT NOT NULL, ref_code TEXT NOT NULL,
    by_name TEXT, note TEXT, at TEXT, bonus REAL NOT NULL DEFAULT 0,
    canceled_at TEXT, canceled_by TEXT, cancel_reason TEXT,
    UNIQUE(agent, kind, ref_code))`);
  READY = true;
}

const N = (x) => (x == null || x === '' ? 0 : Number(x) || 0);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const KINDS = ['وكيل', 'سواق', 'مورد', 'مالك'];
const who = (u) => String((u && (u.username || u.name)) || 'system');
const err = (code, msg, status) => Object.assign(new Error(msg), { code, status: status || 400 });
const isMoneyBoss = (u) => { try { return !!S.moneyBoss(u); } catch (e) { return false; } };

// ضبط/تعديل هدف وكيل لشهر — مالياً بس
function setTarget(agent, period, targetValue, bonusPct, user, note) {
  ensure();
  if (!isMoneyBoss(user)) throw err('FORBIDDEN', 'ضبط أهداف الوكلاء صلاحية مالية (مدير النظام أو المحاسب المسؤول).', 403);
  const a = String(agent || '').trim();
  const per = String(period || '').trim();
  if (!a) throw err('BAD_AGENT', 'كود الوكيل مطلوب');
  if (!PERIOD.test(per)) throw err('BAD_PERIOD', 'الشهر لازم يكون بالشكل YYYY-MM');
  const val = N(targetValue);
  if (val < 0) throw err('BAD_TARGET', 'الهدف لازم يكون صفر أو أكتر');
  const pct = N(bonusPct);
  if (pct < 0 || pct > 100) throw err('BAD_BONUS', 'نسبة المكافأة لازم تكون بين ٠ و١٠٠');
  const at = (D.now && D.now()) || new Date().toISOString();
  D.db.prepare(`INSERT INTO agent_targets(agent,period,target_value,bonus_pct,note,set_by,set_at) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(agent,period) DO UPDATE SET target_value=excluded.target_value,bonus_pct=excluded.bonus_pct,note=excluded.note,set_by=excluded.set_by,set_at=excluded.set_at`)
    .run(a, per, r2(val), pct, note ? String(note).slice(0, 200) : null, who(user), at);
  try { D.audit(who(user), 'agent_target_set', 'agent_targets', a, { period: per, target_value: r2(val), bonus_pct: pct }); } catch (e) {}
  return { ok: true, agent: a, period: per, target_value: r2(val), bonus_pct: pct, by: who(user), at };
}

function targetOf(agent, period) {
  ensure();
  try { return D.db.prepare('SELECT * FROM agent_targets WHERE agent=? AND period=?').get(String(agent || ''), String(period || '')) || null; } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'agenttargets.js:56' }); } catch (x) {} require('./schemafail').warn(e, 'agenttargets.targetOf'); return null;}
}

// حالة الشهر: الهدف + المحقق + النسبة + الزيادة + المكافأة المستحقة (حساب فقط)
function state(agent, period, sums) {
  ensure();
  const t = targetOf(agent, period);
  const s = sums || {};
  const achieved = r2(N(s.month_value));
  if (!t) return { agent: String(agent || ''), period: String(period || ''), target: null, bonus_pct: 0, achieved, pct_of_target: null, over: 0, bonus_due: 0, commission: r2(N(s.month_commission)) };
  const target = r2(N(t.target_value));
  const over = r2(Math.max(0, achieved - target));
  const pctOf = target > 0 ? Math.round((achieved / target) * 1000) / 10 : null;
  const bonus = r2(over * N(t.bonus_pct) / 100);
  return { agent: String(agent || ''), period: String(period || ''), target, bonus_pct: N(t.bonus_pct), achieved, pct_of_target: pctOf, over, bonus_due: bonus, commission: r2(N(s.month_commission)) };
}

// تسجيل إحالة (وكيل جاب وكيل/سواق/مورد) — المبلغ من الإعدادات، والتكرار مش بيتحسب مرتين
function refer(agent, kind, refCode, user, at, note) {
  ensure();
  const a = String(agent || '').trim();
  if (!a) throw err('BAD_AGENT', 'كود الوكيل مطلوب');
  const k = String(kind || '').trim();
  if (!KINDS.includes(k)) throw err('BAD_KIND', 'نوع الإحالة لازم يكون واحد من: ' + KINDS.join(' · '));
  const rc = String(refCode || '').trim();
  if (!rc) throw err('BAD_REF', 'كود المُحال مطلوب');
  const exists = D.db.prepare('SELECT * FROM agent_referrals WHERE agent=? AND kind=? AND ref_code=?').get(a, k, rc);
  if (exists) return { ok: true, duplicate: true, id: exists.id, bonus: r2(N(exists.bonus)) };
  const st = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const bonus = r2(N(st.agent_referral_bonus));
  const when = at || (D.now && D.now()) || new Date().toISOString();
  const id = Number(D.db.prepare('INSERT INTO agent_referrals(agent,kind,ref_code,by_name,note,at,bonus) VALUES(?,?,?,?,?,?,?)')
    .run(a, k, rc, who(user), note ? String(note).slice(0, 200) : null, when, bonus).lastInsertRowid);
  try { D.audit(who(user), 'agent_referral', 'agent_referrals', a, { kind: k, ref: rc, bonus }); } catch (e) {}
  return { ok: true, duplicate: false, id, agent: a, kind: k, ref_code: rc, bonus, at: when };
}

function referralsOf(agent) {
  ensure();
  try { return D.db.prepare('SELECT * FROM agent_referrals WHERE agent=? ORDER BY id DESC').all(String(agent || '')); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'agenttargets.js:95' }); } catch (x) {} return [];}
}
function referralsTotal(agent) {
  ensure();
  try { return r2(D.db.prepare('SELECT COALESCE(SUM(bonus),0) s FROM agent_referrals WHERE agent=? AND canceled_at IS NULL').get(String(agent || '')).s); } catch (e) { return 0; }
}
// إلغاء إحالة: صلاحية مالية + سبب مكتوب
function cancelReferral(id, user, reason) {
  ensure();
  if (!isMoneyBoss(user)) throw err('FORBIDDEN', 'إلغاء الإحالة صلاحية مالية.', 403);
  const why = String(reason || '').trim();
  if (why.length < 10) throw err('BAD_REASON', 'اكتب سبب الإلغاء (١٠ حروف على الأقل)');
  const row = D.db.prepare('SELECT * FROM agent_referrals WHERE id=?').get(Number(id));
  if (!row) throw err('NOT_FOUND', 'الإحالة غير موجودة', 404);
  const at = (D.now && D.now()) || new Date().toISOString();
  D.db.prepare('UPDATE agent_referrals SET canceled_at=?, canceled_by=?, cancel_reason=? WHERE id=?').run(at, who(user), why.slice(0, 300), Number(id));
  try { D.audit(who(user), 'agent_referral_cancel', 'agent_referrals', String(row.agent), { id: Number(id), reason: why.slice(0, 160) }); } catch (e) {}
  return { ok: true, canceled: true, id: Number(id), by: who(user), at };
}

// ---------- المسار ----------
async function route({ req, res, p, method, u, send, readBody, forbid, bad, nf }) {
  if (p[0] !== 'agent-targets') return false;
  const role = String((u && u.role) || '');
  const canSee = isMoneyBoss(u) || ['executive', 'sales_mgr', 'acc_mgr', 'accountant', 'sales'].includes(role);
  if (method === 'GET') {
    if (!canSee) throw forbid('أهداف الوكلاء للإدارة والماليات والمبيعات.');
    const q = new URL(req.url, 'https://x').searchParams;
    const agent = String(q.get('agent') || '');
    if (agent) { send(res, 200, state(agent, String(q.get('period') || ''), { month_value: N(q.get('month_value')), month_commission: N(q.get('month_commission')) })); return true; }
    send(res, 200, { rows: referralsOf(agent), total: referralsTotal(agent) });
    return true;
  }
  if (method === 'POST') {
    const b = await readBody(req);
    const act = String(b.action || 'target');
    if (act === 'refer') { send(res, 200, refer(b.agent, b.kind, b.ref_code, u, b.at, b.note)); return true; }
    if (act === 'cancel-referral') { send(res, 200, cancelReferral(b.id, u, b.reason)); return true; }
    send(res, 200, setTarget(b.agent, b.period, b.target_value, b.bonus_pct, u, b.note));
    return true;
  }
  throw nf();
}

module.exports = { setTarget, targetOf, state, refer, referralsOf, referralsTotal, cancelReferral, route, KINDS };
