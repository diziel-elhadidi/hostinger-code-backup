'use strict';
// invaccess.js — UJ-INV-8 «مين يشوف الأرقام» (WP-28 ملف المستثمرين)
// أرقام المستثمرين (التقييم · الحصص · الأرقام المالية) مش مفتوحة لكل الستاف: الإدارة العليا بس،
// وأي حد تاني بمنحة صريحة بمدة. المنحة بتنتهي بتاريخها وبالإلغاء، والقرار كله متسجل.
//   GET  /api/investor-access                 { rows }
//   POST /api/investor-access                 { user, days?, note? }
//   POST /api/investor-access/:id/revoke      { reason }
//   GET  /api/investor-access/check?user=     { allowed: bool }
const D = require('./db');
const BASE_ROLES = ['admin', 'executive'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const day = (v) => String(v || '').slice(0, 10);
const addDays = (d, n) => { const t = new Date(String(d) + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + (+n || 0)); return t.toISOString().slice(0, 10); };
const today = () => new Date().toISOString().slice(0, 10);

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS investor_access(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL,
    note TEXT, granted_at TEXT, granted_by TEXT,
    revoked_at TEXT, revoked_by TEXT, revoke_reason TEXT)`);
  _ready = true;
  return true;
}
const activeOn = (r, d) => !r.revoked_at && String(r.from_date) <= d && d <= String(r.to_date);
function rows() { ensure(); try { return D.db.prepare('SELECT * FROM investor_access ORDER BY id DESC').all().map((r) => Object.assign({}, r, { active: activeOn(r, today()) })); } catch (e) { return []; } }

function grant(body, u) {
  ensure();
  if (BASE_ROLES.indexOf(String((u && u.role) || '')) < 0) throw forbid('منح رؤية أرقام المستثمرين من الإدارة العليا بس');
  const who = String((body && body.user) || '').trim().slice(0, 80);
  if (!who) throw err('اسم المستخدم مطلوب');
  if (who === String((u && u.username) || '')) throw err('مايتديش منحة لنفسك');
  const days = Math.min(Math.max(+((body && body.days) || 30), 1), 365);
  const from = today(), to = addDays(from, days);
  const ex = rows().find((r) => r.user === who && r.active);
  if (ex) throw err('توجد منحة سارية للمستخدم ' + who + ' لحد ' + ex.to_date);
  const at = D.now(), by = (u && u.username) || 'system';
  const id = Number(D.db.prepare('INSERT INTO investor_access(user,from_date,to_date,note,granted_at,granted_by) VALUES(?,?,?,?,?,?)')
    .run(who, from, to, String((body && body.note) || '').slice(0, 300) || null, at, by).lastInsertRowid);
  try { D.audit(by, 'investor_access_grant', 'investor_access', String(id), { user: who, to }); } catch (e) { }
  return { ok: true, id, user: who, from_date: from, to_date: to };
}
function revoke(id, body, u) {
  ensure();
  const r = (() => { try { return D.db.prepare('SELECT * FROM investor_access WHERE id=?').get(+id); } catch (e) { return null; } })();
  if (!r) throw nf('المنحة غير موجودة');
  if (r.revoked_at) return { ok: true, id: r.id, already: true };
  if (BASE_ROLES.indexOf(String((u && u.role) || '')) < 0) throw forbid('إلغاء المنحة من الإدارة العليا بس');
  const why = String((body && body.reason) || '').trim();
  if (!why) throw err('اكتب سبب إلغاء المنحة');
  D.db.prepare('UPDATE investor_access SET revoked_at=?,revoked_by=?,revoke_reason=? WHERE id=?').run(D.now(), (u && u.username) || 'system', why.slice(0, 300), r.id);
  try { D.audit((u && u.username) || 'system', 'investor_access_revoke', 'investor_access', String(r.id), { reason: why.slice(0, 300) }); } catch (e) { }
  return { ok: true, id: r.id, revoked: true };
}
function canSeeNumbers(u) {
  const role = String((u && u.role) || '');
  if (BASE_ROLES.indexOf(role) >= 0) return true;
  const who = String((u && u.username) || '');
  if (!who) return false;
  return rows().some((r) => r.user === who && r.active);
}
function assertCanSeeNumbers(u) { if (!canSeeNumbers(u)) throw forbid('أرقام المستثمرين مقفولة عليك — محتاج منحة من الإدارة العليا'); return true; }

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'investor-access') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  const q = ctx.url && ctx.url.searchParams;
  if (method === 'GET' && p[1] === 'check') { send(ctx.res, 200, { user: q && q.get('user'), allowed: canSeeNumbers({ username: q && q.get('user'), role: (q && q.get('role')) || '' }) }); return true; }
  // INVACCESS-GET-GUARDED (١ يناير ٢٠٢٧، أمر main): قايمة المنح كانت بترجع لأي مستخدم مسجّل.
  //   assertCanSeeNumbers كان مبني ومصدّر وليه صفر نداءات (حارس ميت). اتوصّل هنا: سجل مين بيشوف
  //   أرقام المستثمرين مايتقريش غير للإدارة العليا أو صاحب منحة سارية.
  if (method === 'GET') { assertCanSeeNumbers(u); send(ctx.res, 200, { rows: rows() }); return true; }
  if (method === 'POST' && p[1] && p[2] === 'revoke') { const b = await readBody(ctx.req, 8192); send(ctx.res, 200, revoke(p[1], b, u)); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 8192); send(ctx.res, 200, grant(b, u)); return true; }
  return false;
}
module.exports = { ensure, rows, grant, revoke, canSeeNumbers, assertCanSeeNumbers, route, BASE_ROLES };
