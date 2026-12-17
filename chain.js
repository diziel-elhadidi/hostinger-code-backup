'use strict';
// h50: سلسلة قاطرة ← مقطورة ← سواق ← وكيل — الجداول والسجل بس (من غير واجهة، لحد ما المصفوفة تتفق نهائيًا)
//   - السجل append-only: إضافة بس، مفيش تعديل ولا حذف.
//   - مين يقرأ: الاستعلام نفسه بيقيّد الوكيل على شاحناته هو (مش في الواجهة).
//   - قرار واحد في مكان واحد: canDecide(u, action, ctx) — أي تغيير في المصفوفة بيتعمل هنا بس.
const D = require('./db');

const ACTIONS = {
  trailer_link: 'ربط مقطورة بقاطرة',
  trailer_unlink: 'فك مقطورة عن قاطرة',
  driver_link: 'ربط سائق بشاحنة',
  driver_unlink: 'فك ربط سائق',
  agent_assign: 'تحويل شاحنة لوكيل',
  agent_unassign: 'سحب شاحنة من وكيل',
};
const DECIDERS = ['admin', 'executive', 'operations', 'data'];   // أدوار المكتب اللي ليها قرار في السلسلة
const OWNER_ROLES = ['admin', 'executive'];                       // تحويل الوكيل للأدمن والتنفيذي (والمالك)
const ACTIVE_OPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

// هل المستخدم ده وكيل الشاحنة دي؟
function agentOfTruck(truck) { const t = D.db.prepare('SELECT code, agent FROM trucks WHERE code=?').get(String(truck || '')); return t ? String(t.agent || '') : ''; }
function agentCodeOfUser(u) { if (!u || u.role !== 'agent') return ''; if (u.party) return String(u.party);   // كود الوكيل على حساب الدخول
  try { const a = D.db.prepare('SELECT code FROM agents WHERE user_id=?').get(u.id); return a ? String(a.code || '') : ''; } catch { return ''; } }
function truckInTrip(truck) { return D.db.prepare('SELECT code FROM operations WHERE truck=?' + D.noTest('operations')).all(String(truck || '')).length > 0; }

// ===== المصفوفة: قرار واحد في مكان واحد =====
// action: مفتاح من ACTIONS. ctx: { truck, inTrip }
function canDecide(u, action, ctx) {
  if (!u || !action) return { ok: false, why: 'لا يوجد قرار' };
  const c = ctx || {};
  if (u.role === 'admin' || u.role === 'executive') return { ok: true, role: u.role };
  if (action === 'agent_assign' || action === 'agent_unassign') return { ok: false, why: 'تحويل الشاحنة بين الوكلاء للأدمن والتنفيذي بس' };   // بند ٤
  if (c.inTrip) return { ok: false, why: 'الشاحنة على رحلة جارية — القرار للأدمن أو التنفيذي' };                                          // بند ٣
  if (u.role === 'agent') {                                                                                                              // بند ١ و٢: الوكيل على شاحناته هو
    const mine = agentCodeOfUser(u); const t = agentOfTruck(c.truck);
    return mine && t && mine === t ? { ok: true, role: 'agent' } : { ok: false, why: 'الشاحنة دي مش على وكالتك' };
  }
  if (DECIDERS.includes(u.role)) return { ok: true, role: u.role };
  return { ok: false, why: 'مالكش صلاحية قرار في السلسلة' };
}

// ===== السجل (إضافة بس) =====
function log(u, action, ctx) {
  const c = ctx || {};
  const dec = canDecide(u, action, c);
  if (!dec.ok) throw new Error(dec.why || 'لا توجد صلاحية');
  const now = D.now();
  D.db.prepare('INSERT INTO chain_log (at, kind, truck, trailer, driver, agent, from_value, to_value, reason, decided_by, decision_role, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(now, action, c.truck || null, c.trailer || null, c.driver || null, c.agent || null, c.from == null ? null : String(c.from), c.to == null ? null : String(c.to), String(c.reason || '').slice(0, 300), u.username, dec.role, String(c.note || '').slice(0, 300), now);
  try { D.audit(u.username, 'chain_' + action, 'trucks', c.truck || '', { from: c.from, to: c.to, role: dec.role }); } catch {}
  return { ok: true, role: dec.role, at: now };
}

// ===== القراءة: التقييد في الاستعلام نفسه =====
// الإدارة: كل الحركات. الوكيل: حركات شاحناته هو بس (JOIN على trucks.agent). غيره: مفيش.
function list(u, opts) {
  const o = opts || {}; const lim = Math.min(+o.limit || 200, 500);
  if (!u) return [];
  if (['admin', 'executive'].includes(u.role)) {
    const q = o.truck ? 'SELECT * FROM chain_log WHERE truck=? ORDER BY id DESC LIMIT ?' : 'SELECT * FROM chain_log ORDER BY id DESC LIMIT ?';
    return (o.truck ? D.db.prepare(q).all(String(o.truck), lim) : D.db.prepare(q).all(lim));
  }
  if (u.role === 'agent') {
    const mine = agentCodeOfUser(u);
    if (!mine) return [];
    return D.db.prepare('SELECT l.* FROM chain_log l JOIN trucks t ON t.code=l.truck WHERE t.agent=? ORDER BY l.id DESC LIMIT ?').all(mine, lim);   // الوكيل مايشوفش غير شاحناته
  }
  if (['operations', 'data'].includes(u.role)) {   // سيلز والمحاسب مش بيشوفوا سجل الحركات (طلب المالك)
    const q = o.truck ? 'SELECT * FROM chain_log WHERE truck=? ORDER BY id DESC LIMIT ?' : 'SELECT * FROM chain_log ORDER BY id DESC LIMIT ?';
    return (o.truck ? D.db.prepare(q).all(String(o.truck), lim) : D.db.prepare(q).all(lim));
  }
  return [];
}

function route(ctx) {
  const { res, p, method, u, send, nf, forbid } = ctx;
  if (p[0] !== 'chain') return false;
  if (method === 'GET') { return send(res, 200, { rows: list(u, { truck: p[1] || '' }) }), true; }
  throw forbid('السجل إضافة من مسارات الربط بس');
}

module.exports = { route, canDecide, log, list, ACTIONS, agentOfTruck, agentCodeOfUser };
