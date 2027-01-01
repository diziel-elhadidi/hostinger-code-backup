'use strict';
// 2026-12-15 (قرار محمد): التشكيلة = قاطرة + مقطورة وحدتين منفصلتين، والسواق يبدّل بينهم.
// الفك والربط بيد المالك أو مدير رحلات مفوّض من المالك فقط. السائق يرى التشكيلة التي يعمل عليها ولا يعملها.
// كل ربط/فك حدث مستقل في trip_combination + صف في action_log، فالرحلة بتفضل عارفة كل تشكيلة اشتغلت بيها.
const D = require('./db');
const AL = require('./actionlog');

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS trip_combination (
    id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL, tractor TEXT NOT NULL, trailer TEXT,
    attached_at TEXT, detached_at TEXT, attached_by TEXT, detached_by TEXT, detach_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  for (const s of [
    'CREATE INDEX IF NOT EXISTS tc_trip ON trip_combination(trip, detached_at)',
    'CREATE INDEX IF NOT EXISTS tc_tractor ON trip_combination(tractor, detached_at)',
    'CREATE INDEX IF NOT EXISTS tc_trailer ON trip_combination(trailer, detached_at)',
    'CREATE UNIQUE INDEX IF NOT EXISTS tc_open ON trip_combination(trip) WHERE detached_at IS NULL',
  ]) { try { D.db.exec(s); } catch (e) {} }
  ready = true;
}
// SEC-COMBINATION-ANON (١ يناير ٢٠٢٧): قايمة أدوار شاشات الداشبورد — نفس قايمة _DASH_ROLES في server.js:3168.
// الغرض: التشكيلة تتقرا بالستاف أو بصاحب الرحلة (السواق) أو مالك/مدير القاطرة — مش أي حد داخل.
const DASH_ROLES = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr', 'operations', 'ops_mgr', 'sales', 'sales_mgr', 'data', 'reviewer', 'fleet_mgr', 'privacy_officer'];
const isDashStaff = (u) => !!u && DASH_ROLES.includes(String(u.role || ''));

const now = () => (typeof D.now === 'function' ? D.now() : new Date().toISOString());
const bad = (m, s) => Object.assign(new Error(m), { status: s || 400 });

function tripOf(code) { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')); } catch (e) { return null; } }
function truckOf(code) { try { return D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(code || '')); } catch (e) { return null; } }
function trailerOf(code) { try { return D.db.prepare('SELECT * FROM trailers WHERE code=?').get(String(code || '')); } catch (e) { return null; } }
function driverCodeOf(user) { try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(user && user.id); return r ? String(r.code) : null; } catch (e) { return null; } }

// مَن يستطيع الربط/الفك: مالك القاطرة، أو مدير رحلات مفوّض منها. لا سائق، لا سلسلة تفويض.
function canAttach(tractor, user) {
  if (!user) return { ok: false, why: 'لا يوجد حساب' };
  const LK = require('./linking');
  if (LK.isRealOwner(tractor, user)) return { ok: true, as: 'owner' };
  if (LK.canManage(tractor, user, 'trips')) return { ok: true, as: 'trips_manager' };
  return { ok: false, why: 'الفك والربط بيد المالك أو مدير رحلات مفوّض من المالك بس' };
}
function current(trip) { ensure(); return D.db.prepare('SELECT * FROM trip_combination WHERE trip=? AND detached_at IS NULL ORDER BY id DESC LIMIT 1').get(String(trip || '')) || null; }
function history(trip) { ensure(); return D.db.prepare('SELECT * FROM trip_combination WHERE trip=? ORDER BY id').all(String(trip || '')); }

function attach({ trip, tractor, trailer, note, user, ip }) {
  ensure();
  const t = tripOf(trip); if (!t) throw bad('الرحلة غير موجودة', 404);
  const tr = truckOf(tractor); if (!tr) throw bad('القاطرة غير موجودة', 404);
  const tl = trailer ? trailerOf(trailer) : null;
  if (trailer && !tl) throw bad('المقطورة غير موجودة', 404);
  const perm = canAttach(tractor, user);
  if (!perm.ok) throw bad(perm.why, 403);
  const at = now();
  const cur = current(trip);
  if (cur && String(cur.tractor) === String(tractor) && String(cur.trailer || '') === String(trailer || '')) {
    return { ok: true, id: cur.id, already: true, trip, tractor, trailer: cur.trailer || null };
  }
  let closed = null;
  if (cur) {
    D.db.prepare('UPDATE trip_combination SET detached_at=?, detached_by=?, detach_reason=? WHERE id=?').run(at, user.username, 'تغيير التشكيلة', cur.id);
    AL.log({ action: 'trip_combination_detach', entity: 'trip_combination', entity_id: String(cur.id), before: { trip: cur.trip, tractor: cur.tractor, trailer: cur.trailer || null, attached_at: cur.attached_at }, after: { detached_at: at }, detail: 'فك تلقائي قبل تشكيلة جديدة', username: user.username, role: user.role, surface: 'app', ip: ip || '-', request_id: 'tc-' + cur.id });
    closed = cur.id;
  }
  const isT = (D.isTestVal(t.is_test) ? 1 : 0);   // IS-TEST-TRUTHINESS: operations.is_test نص «0.0» و!!'0.0' = true
  const id = Number(D.db.prepare(`INSERT INTO trip_combination(trip,tractor,trailer,attached_at,attached_by,note,created_at,created_by,is_test)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(String(trip), String(tractor), trailer ? String(trailer) : null, at, user.username, String(note || '').slice(0, 200) || null, at, user.username, isT).lastInsertRowid);
  AL.log({ action: 'trip_combination_attach', entity: 'trip_combination', entity_id: String(id), before: closed ? { closed: closed } : null, after: { trip: String(trip), tractor: String(tractor), trailer: trailer ? String(trailer) : null, attached_at: at }, detail: 'ربط تشكيلة (' + perm.as + ')', username: user.username, role: user.role, surface: 'app', ip: ip || '-', request_id: 'tc-' + id });
  return { ok: true, id, trip: String(trip), tractor: String(tractor), trailer: trailer ? String(trailer) : null, attached_at: at, closed, as: perm.as };
}

function detach({ trip, id, reason, user, ip }) {
  ensure();
  let row = null;
  if (id) row = D.db.prepare('SELECT * FROM trip_combination WHERE id=?').get(Number(id) || 0);
  else if (trip) row = current(trip);
  if (!row) throw bad('لا توجد تشكيلة مفتوحة لهذه الرحلة', 404);
  if (row.detached_at) throw bad('هذه التشكيلة مقفلة بالفعل', 400);
  const perm = canAttach(row.tractor, user);
  if (!perm.ok) throw bad(perm.why, 403);
  const at = now();
  D.db.prepare('UPDATE trip_combination SET detached_at=?, detached_by=?, detach_reason=? WHERE id=?').run(at, user.username, String(reason || '').slice(0, 200) || 'فك التشكيلة', row.id);
  AL.log({ action: 'trip_combination_detach', entity: 'trip_combination', entity_id: String(row.id), before: { trip: row.trip, tractor: row.tractor, trailer: row.trailer || null, attached_at: row.attached_at }, after: { detached_at: at }, detail: String(reason || '').slice(0, 200), username: user.username, role: user.role, surface: 'app', ip: ip || '-', request_id: 'tc-' + row.id });
  return { ok: true, id: row.id, detached_at: at, as: perm.as };
}

async function route({ req, res, p, method, send, readBody, u, ip }) {
  if (p[0] !== 'links' || p[1] !== 'combination') return false;
  const nf = (m) => Object.assign(new Error(m), { status: 404 });
  if (method === 'GET' && !p[2]) {
    const qs = new URLSearchParams(String(req.url || '').split('?')[1] || '');
    const trip = String(qs.get('trip') || '').trim();
    if (!trip) throw Object.assign(new Error('حدد الرحلة'), { status: 400 });
    const t = tripOf(trip); if (!t) throw nf('الرحلة غير موجودة');
    // السائق يرى تشكيلة رحلته فقط — لا أي رحلة
    // SEC-COMBINATION-ANON (١ يناير ٢٠٢٧): الشرط القديم كان `dc && ...` فالمجهول (dc = null) بيعدّي
    // وبياخد التشكيلة كاملة بكود الرحلة بس. القاعدة الجديدة مقفولة افتراضيًا: ستاف أو سواق الرحلة
    // نفسها أو مالك/مدير القاطرة — وأي حد تاني ٤٠٣ (والمجهول ٤٠١).
    if (!u) throw Object.assign(new Error('سجّل الدخول'), { status: 401 });
    const dc = driverCodeOf(u);
    const LK = require('./linking');
    const isMgr = LK.isRealOwner(t.truck || '', u) || LK.canManage(t.truck || '', u, 'trips');
    const isDriverOfTrip = !!dc && String(t.driver || '') === dc;
    if (!isDashStaff(u) && !isMgr && !isDriverOfTrip) throw Object.assign(new Error('ليست رحلتك'), { status: 403 });
    return send(res, 200, { trip, current: current(trip), history: history(trip), can_attach: canAttach(t.truck || '', u).ok }), true;
  }
  if (method === 'POST' && p[2] === 'attach') {
    const b = await readBody(req);
    return send(res, 200, attach({ trip: b.trip, tractor: b.tractor, trailer: b.trailer, note: b.note, user: u, ip })), true;
  }
  if (method === 'POST' && p[2] === 'detach') {
    const b = await readBody(req);
    return send(res, 200, detach({ trip: b.trip, id: b.id, reason: b.reason, user: u, ip })), true;
  }
  return false;
}

module.exports = { ensure, attach, detach, current, history, canAttach, route };
