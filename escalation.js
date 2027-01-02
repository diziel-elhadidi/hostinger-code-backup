'use strict';
// escalation.js — بند ٣٥٩: تصعيد أي قسم متأخر عن خطته بقرار مكتوب في مراجعة الأسبوع، بسببه.
// الموجود: deptplan.js بيحسب فرق الخطة (target/actual) وcompute.js بيطلّع تنبيه «فرق خطة القسم».
// الناقص كان **قرار مكتوب**: القسم المتأخر ما يتقفلش أسبوعه بلا كلمة — ياخد قرار (خطة تعويض / تمديد بسبب /
// إعادة توزيع موارد) مكتوب باسم صاحبه ووقته، ويتحفظ كسجل قابل للمراجعة.
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS dept_escalations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dept TEXT NOT NULL,
  period TEXT NOT NULL,          -- YYYY-Www أو YYYY-MM (أسبوع المراجعة)
  decision TEXT NOT NULL,        -- خطة تعويض / تمديد بسبب / إعادة توزيع موارد / إغلاق الفرق
  reason TEXT NOT NULL,
  by TEXT, at TEXT
)`);
D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ix_dept_esc ON dept_escalations(dept, period)');

const DECISIONS = ['خطة تعويض', 'تمديد بسبب', 'إعادة توزيع موارد', 'إغلاق الفرق'];
const weekOf = (d) => {
  const dt = d ? new Date(String(d).slice(0, 10) + 'T00:00:00Z') : new Date();
  const day = dt.getUTCDay() || 7; dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const y = dt.getUTCFullYear(); const w = Math.ceil(((dt - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return y + '-W' + String(w).padStart(2, '0');
};
const currentPeriod = () => weekOf();

// أقسام متأخرة عن خطتها (قراءة فقط) + قرارها المسجل إن وجد
function pending(period) {
  const per = String(period || currentPeriod());
  let plans = [];
  try { plans = D.db.prepare('SELECT * FROM dept_plans').all(); } catch (e) { plans = []; }
  const decided = new Map();
  try { for (const r of D.db.prepare('SELECT * FROM dept_escalations WHERE period=?').all(per)) decided.set(r.dept, r); } catch (e) {}
  const DP = require('./deptplan');
  // DEPT-PLAN-ALERT (2026-12-25): لو عمود explained_at مش موجود، مفيش تفسير متتبَّع — منبلّغش صفوف كاذبة
  if (!DP.trackingOn(D.db)) return [];
  const out = [];
  for (const p of plans) {
    let need = false, diff = null;
    try { need = DP.needsExplanation(p); diff = DP.variance ? DP.variance(p.target, p.actual) : null; } catch (e) { need = false; }
    if (!need) continue;
    const d = decided.get(p.dept) || null;
    out.push({ dept: p.dept, period: per, target: p.target == null ? null : Number(p.target), actual: p.actual == null ? null : Number(p.actual), diff, decided: !!d, decision: d ? d.decision : null, reason: d ? d.reason : null, by: d ? d.by : null, at: d ? d.at : null });
  }
  return out;
}

// تسجيل القرار (قسم + أسبوع = قرار واحد، والتعديل بيستبدل بسبب واضح)
function decide({ dept, period, decision, reason, user }) {
  const dp = String(dept || '').trim();
  const per = String(period || currentPeriod()).trim();
  const dec = String(decision || '').trim();
  const why = String(reason || '').trim();
  if (!dp) { const e = new Error('القسم مطلوب'); e.status = 400; throw e; }
  if (!DECISIONS.includes(dec)) { const e = new Error('القرار لازم يكون واحد من: ' + DECISIONS.join(' · ')); e.status = 400; throw e; }
  if (why.length < 10) { const e = new Error('اكتب سبب/تفاصيل القرار (١٠ حروف على الأقل) — القرار المكتوب هو اللي بيمنع التصعيد يضيع'); e.status = 400; throw e; }
  const at = new Date().toISOString(), by = String((user && (user.name || user.username)) || 'system');
  D.db.prepare(`INSERT INTO dept_escalations(dept,period,decision,reason,by,at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(dept,period) DO UPDATE SET decision=excluded.decision,reason=excluded.reason,by=excluded.by,at=excluded.at`)
    .run(dp, per, dec, why.slice(0, 500), by, at);
  try { D.audit((user && user.username) || 'system', 'dept_escalation', 'dept_plans', dp, { period: per, decision: dec, reason: why.slice(0, 160) }); } catch (e) {}
  return { ok: true, dept: dp, period: per, decision: dec, by, at };
}

async function route({ req, res, p, method, u, send, readBody, forbid, bad, nf }) {
  if (p[0] !== 'escalations') return false;
  const role = String((u && u.role) || '');
  if (!['admin', 'executive'].includes(role)) throw forbid('مراجعة تصعيد الأقسام للإدارة العليا.');
  if (method === 'GET') {
    const per = String((new URL(req.url, 'https://x')).searchParams.get('period') || '');
    const rows = pending(per);
    send(res, 200, { period: per || currentPeriod(), count: rows.length, undecided: rows.filter((x) => !x.decided).length, rows });
    return true;
  }
  if (method === 'POST') { const b = await readBody(req); send(res, 200, decide({ dept: b.dept, period: b.period, decision: b.decision, reason: b.reason, user: u })); return true; }
  throw nf();
}

// بند ٤٢٢: وضع خطة القسم (الهدف الشهري) — الجزء اللي كان ناقص. الجدول dept_plans موجود في meta.js،
// وده مسار الكتابة الوحيد ليه: مدير القسم أو الإدارة العليا، هدف واحد لكل قسم/شهر.
function setPlan({ dept, period, target, user }) {
  const dp = String(dept || '').trim();
  const per = String(period || '').trim();
  const t = Number(target);
  if (!dp) { const e = new Error('القسم مطلوب'); e.status = 400; throw e; }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(per)) { const e = new Error('الشهر يجب أن يكون بالشكل YYYY-MM'); e.status = 400; throw e; }
  if (!isFinite(t) || t < 0) { const e = new Error('الهدف لازم يكون رقم صفر أو أكتر'); e.status = 400; throw e; }
  const at = new Date().toISOString(), by = String((user && (user.name || user.username)) || 'system');
  const row = (() => { try { return D.db.prepare('SELECT id FROM dept_plans WHERE dept=? AND period=?').get(dp, per); } catch (e) { return null; } })();
  if (row) D.db.prepare('UPDATE dept_plans SET target=? WHERE id=?').run(t, row.id);
  else D.db.prepare('INSERT INTO dept_plans(dept,period,target,actual) VALUES(?,?,?,0)').run(dp, per, t);
  try { D.audit((user && user.username) || 'system', 'dept_plan_set', 'dept_plans', dp, { period: per, target: t }); } catch (e) {}
  return { ok: true, dept: dp, period: per, target: t, by, at };
}
function plans(period) {
  const per = String(period || '').trim();
  try { return per ? D.db.prepare('SELECT * FROM dept_plans WHERE period=? ORDER BY dept').all(per) : D.db.prepare('SELECT * FROM dept_plans ORDER BY period DESC, dept').all(); } catch (e) { return []; }
}

async function route2(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, bad, nf } = ctx;
  if (p[0] !== 'dept-plan') return false;
  const role = String((u && u.role) || '');
  const mgr = require('./roles').roleIn(u, ['admin', 'executive', 'sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr']);
  if (method === 'GET') { send(res, 200, { rows: plans(String((new URL(req.url, 'https://x')).searchParams.get('period') || '')) }); return true; }
  if (method === 'POST') { if (!mgr) throw forbid('وضع خطة القسم لمدير القسم أو الإدارة.'); const b = await readBody(req); send(res, 200, setPlan({ dept: b.dept, period: b.period, target: b.target, user: u })); return true; }
  throw nf();
}

module.exports = { DECISIONS, weekOf, currentPeriod, pending, decide, setPlan, plans, route, route2 };
