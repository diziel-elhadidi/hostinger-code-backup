'use strict';
// agenttargets.js — ٢٠٢٦-١٢-١٨ · بند ٢٠٣: أهداف وعمولات وإحالات لشبكة الوكلاء.
//
// اللي موجود على الفرع في agent.js: عمولة تسجيل ثابتة (`reg_fee`) ونسبة من النقلة (`trip_pct`)
// وأرقام الشهر (`sum.month_commission`). اللي **مش موجود**: هدف شهري، ومكافأة فوق الهدف، وإحالات.
//
// الموديول ده بيضيف التلاتة من غير ما يلمس agent.js:
//   · هدف شهري لكل وكيل (قيمة نقلات بالجنيه) + نسبة مكافأة فوق الهدف — الاتنين يتحددوا من الشاشة.
//   · حساب التقدم والمكافأة المستحقة من نفس أرقام agent.stats (مش إعادة حساب).
//   · إحالة: وكيل يحيل وكيل/عميل، ولكل إحالة مبلغ ثابت يتحدد في الإعدادات.
//
// **مفيش نسب مخترعة هنا**: `bonus_pct` و`referral_bonus` بيقروا من الهدف نفسه أو من الإعدادات،
// والافتراضي صفر = مفيش مكافأة لحد ما محمد يحدد الرقم.
const D = require('./db');

const TABLE = `CREATE TABLE IF NOT EXISTS agent_targets(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent TEXT NOT NULL, month TEXT NOT NULL,
  target_value REAL NOT NULL DEFAULT 0,
  bonus_pct REAL NOT NULL DEFAULT 0,
  set_by TEXT, set_at TEXT, note TEXT,
  UNIQUE(agent, month));
CREATE TABLE IF NOT EXISTS agent_referrals(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL,
  bonus REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'مسجلة',
  created_at TEXT, created_by TEXT, note TEXT,
  UNIQUE(referrer, kind, code));`;

function ensure() { D.db.exec(TABLE); }
function err(m, s, c) { const e = new Error(m); e.status = s || 400; if (c) e.code = c; return e; }
const N = (v) => +v || 0;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const now = () => (typeof D.now === 'function' ? D.now() : new Date().toISOString());
const monthOf = (d) => String(d || '').slice(0, 7);

function boss(u) { try { return !!require('./scope').moneyBoss(u); } catch (e) { return false; } }

// الهدف الشهري: بيتحدد من مسؤول مالي، وبيتسجل في التدقيق
function setTarget(agentCode, month, value, bonusPct, u, note) {
  ensure();
  const a = String(agentCode || '').trim(), m = String(month || '').trim();
  if (!a) throw err('كود الوكيل مطلوب');
  if (!/^\d{4}-\d{2}$/.test(m)) throw err('الشهر لازم يكون بصيغة YYYY-MM');
  if (!boss(u)) throw err('هدف الوكيل بيتحدده مسؤول مالي', 403, 'FORBIDDEN');
  const v = N(value), b = N(bonusPct);
  if (v < 0) throw err('الهدف مش ممكن يكون سالب');
  if (b < 0 || b > 100) throw err('نسبة المكافأة بين ٠ و١٠٠');
  const who = (u && (u.username || u.name)) || 'system';
  D.db.prepare(`INSERT INTO agent_targets(agent,month,target_value,bonus_pct,set_by,set_at,note) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(agent,month) DO UPDATE SET target_value=excluded.target_value, bonus_pct=excluded.bonus_pct,
    set_by=excluded.set_by, set_at=excluded.set_at, note=excluded.note`).run(a, m, v, b, who, now(), String(note || '').slice(0, 300) || null);
  try { D.audit(who, 'agent_target_set', 'agent_targets', a, { month: m, target: v, bonus_pct: b }); } catch (e) {}
  return { ok: true, agent: a, month: m, target_value: v, bonus_pct: b };
}

function targetOf(agentCode, month) {
  ensure();
  const r = D.db.prepare('SELECT * FROM agent_targets WHERE agent=? AND month=?').get(String(agentCode), String(month));
  return r || null;
}

// الحساب: بياخد أرقام agent.stats زي ما هي (value الشهر) — مش بيعيد حساب النقلات
function state(agentCode, month, sum) {
  const t = targetOf(agentCode, month);
  const achieved = r2(N(sum && sum.month_value != null ? sum.month_value : (sum && sum.value)));
  const commission = r2(N(sum && sum.month_commission));
  if (!t) return { agent: agentCode, month, target: null, achieved, commission, pct_of_target: null, bonus_due: 0, over: 0 };
  const target = N(t.target_value), pct = N(t.bonus_pct);
  const over = r2(Math.max(0, achieved - target));
  const bonus = pct > 0 ? r2(over * pct / 100) : 0;
  return {
    agent: agentCode, month, target, bonus_pct: pct, achieved, commission,
    pct_of_target: target > 0 ? Math.round((achieved / target) * 1000) / 10 : null,
    over, bonus_due: bonus,
  };
}

// الإحالات
function refer(referrer, kind, code, u, bonus, note) {
  ensure();
  const rf = String(referrer || '').trim(), k = String(kind || '').trim(), c = String(code || '').trim();
  if (!rf || !k || !c) throw err('الإحالة محتاجة وكيل ونوع وكود');
  if (!['وكيل', 'عميل', 'مالك', 'سائق'].includes(k)) throw err('نوع الإحالة: وكيل أو عميل أو مالك أو سائق');
  const who = (u && (u.username || u.name)) || 'system';
  const b = bonus == null ? N((typeof D.getSettings === 'function' ? (D.getSettings() || {}).agent_referral_bonus : 0)) : N(bonus);
  const dup = D.db.prepare('SELECT id FROM agent_referrals WHERE referrer=? AND kind=? AND code=?').get(rf, k, c);
  if (dup) return { ok: true, duplicate: true, id: dup.id };
  const r = D.db.prepare('INSERT INTO agent_referrals(referrer,kind,code,bonus,status,created_at,created_by,note) VALUES(?,?,?,?,?,?,?,?)')
    .run(rf, k, c, b, 'مسجلة', now(), who, String(note || '').slice(0, 300) || null);
  try { D.audit(who, 'agent_referral', 'agent_referrals', rf, { kind: k, code: c, bonus: b }); } catch (e) {}
  return { ok: true, id: r.lastInsertRowid, referrer: rf, kind: k, code: c, bonus: b };
}

function referralsOf(agentCode) {
  ensure();
  return D.db.prepare('SELECT * FROM agent_referrals WHERE referrer=? ORDER BY id DESC').all(String(agentCode));
}

function referralsTotal(agentCode) {
  return r2(referralsOf(agentCode).filter((x) => x.status !== 'ملغاة').reduce((a, x) => a + N(x.bonus), 0));
}

function cancelReferral(id, u, reason) {
  ensure();
  if (!boss(u)) throw err('إلغاء الإحالة لمسؤول مالي', 403, 'FORBIDDEN');
  const why = String(reason || '').trim();
  if (why.length < 5) throw err('اكتب سبب الإلغاء (٥ حروف على الأقل)');
  const row = D.db.prepare('SELECT * FROM agent_referrals WHERE id=?').get(+id);
  if (!row) throw err('الإحالة غير موجودة', 404, 'NOT_FOUND');
  if (row.status === 'ملغاة') return { ok: true, duplicate: true };
  const who = (u && (u.username || u.name)) || 'system';
  D.db.prepare("UPDATE agent_referrals SET status='ملغاة', note=? WHERE id=?").run(why.slice(0, 300), +id);
  try { D.audit(who, 'agent_referral_cancel', 'agent_referrals', row.referrer, { id: +id, reason: why.slice(0, 300) }); } catch (e) {}
  return { ok: true, canceled: true };
}

// المسار: قراءة حالة وكيل لشهر، وتحديد هدف (مالي)، وتسجيل إحالة
async function route({ res, p, method, u, send, forbid, nf, readBody }) {
  if (p[0] !== 'agent-targets' || !p[1]) return false;
  const code = decodeURIComponent(p[1]);
  const body = method === 'POST' ? await readBody() : {};
  if (p[2] === 'referrals' && method === 'GET') {
    return send(res, 200, { ok: true, agent: code, rows: referralsOf(code), total: referralsTotal(code) }), true;
  }
  if (p[2] === 'referrals' && method === 'POST') {
    return send(res, 200, refer(code, body.kind, body.code, u, body.bonus, body.note)), true;
  }
  if (p[2] === 'referrals' && p[3] === 'cancel' && method === 'POST') {
    return send(res, 200, cancelReferral(body.id, u, body.reason)), true;
  }
  if (!p[2] && method === 'POST') {
    return send(res, 200, setTarget(code, body.month, body.target_value, body.bonus_pct, u, body.note)), true;
  }
  if (!p[2] && method === 'GET') {
    const month = String((body.month || '') || new Date().toISOString().slice(0, 7));
    let sum = null;
    try { const AG = require('./agent'); const comp = require('./compute').computeAll(); const row = AG.byCode(code); sum = row ? AG.stats(comp, row).sum : null; } catch (e) { sum = null; }
    return send(res, 200, Object.assign({ ok: true }, state(code, month, sum), { referrals_total: referralsTotal(code) })), true;
  }
  throw nf();
}

module.exports = { ensure, setTarget, targetOf, state, refer, referralsOf, referralsTotal, cancelReferral, route, monthOf };
