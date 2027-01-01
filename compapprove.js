'use strict';
// compapprove.js — UJ-CP-3 «مين بيعتمد التعويض» (WP-29)
// لكل نوع تعويض مسؤول اعتماد مكتوب: افتراضيًا مدير النظام والمدير التنفيذي، ويمكن تخصيص نوع معيّن.
// الاعتماد بيتفرض في الكود: اللي مش من المسؤولين بيترفض ٤٠٣، والنوع من غير مسؤول = مقفول.
//   GET  /api/compensation-approvers                  { rows, defaults }
//   POST /api/compensation-approvers                  { kind, roles[] }
//   GET  /api/compensation-approvers/check?kind=&role=
const D = require('./db');
const DEFAULT_ROLES = ['admin', 'executive'];
const KNOWN_ROLES = ['admin', 'executive', 'accountant', 'fin_mgr', 'operations', 'sales', 'hr'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS comp_approvers(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL UNIQUE,
    roles TEXT NOT NULL,
    updated_at TEXT, updated_by TEXT)`);
  _ready = true;
  return true;
}
function rows() { ensure(); try { return D.db.prepare('SELECT * FROM comp_approvers ORDER BY kind').all().map((r) => ({ kind: r.kind, roles: String(r.roles || '').split(',').map((x) => x.trim()).filter(Boolean), updated_at: r.updated_at, updated_by: r.updated_by })); } catch (e) { return []; } }

function rolesFor(kind) {
  ensure();
  const k = String(kind || '').trim();
  const ex = rows().find((r) => r.kind === k);
  return ex && ex.roles.length ? ex.roles : DEFAULT_ROLES.slice();
}

function setApprovers(kind, roles, u) {
  ensure();
  if (String((u && u.role) || '') !== 'admin') throw forbid('مسؤولي اعتماد التعويضات بيتحددوا من مدير النظام بس');
  const k = String(kind || '').trim().slice(0, 80);
  if (!k) throw err('نوع التعويض مطلوب');
  const rs = (Array.isArray(roles) ? roles : []).map((x) => String(x || '').trim()).filter(Boolean);
  if (!rs.length) throw err('اختار مسؤول اعتماد واحد على الأقل');
  const badRole = rs.filter((r) => KNOWN_ROLES.indexOf(r) < 0);
  if (badRole.length) throw err('دور غير معروف: ' + badRole.join(', ') + ' — المتاح: ' + KNOWN_ROLES.join(' · '));
  const at = D.now(), by = (u && u.username) || 'system';
  const ex = (() => { try { return D.db.prepare('SELECT * FROM comp_approvers WHERE kind=?').get(k); } catch (e) { return null; } })();
  if (ex) D.db.prepare('UPDATE comp_approvers SET roles=?,updated_at=?,updated_by=? WHERE id=?').run(rs.join(','), at, by, ex.id);
  else D.db.prepare('INSERT INTO comp_approvers(kind,roles,updated_at,updated_by) VALUES(?,?,?,?)').run(k, rs.join(','), at, by);
  try { D.audit(by, 'comp_approvers_set', 'comp_approvers', k, { roles: rs }); } catch (e) { }
  return { ok: true, kind: k, roles: rs };
}

function canApprove(kind, u) { return rolesFor(kind).indexOf(String((u && u.role) || '')) >= 0; }
function assertApprover(kind, u) {
  if (!canApprove(kind, u)) throw forbid('اعتماد تعويض «' + String(kind || '') + '» مش من صلاحيتك — المسؤولين: ' + rolesFor(kind).join(' · '));
  return true;
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'compensation-approvers') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  const q = ctx.url && ctx.url.searchParams;
  if (method === 'GET' && p[1] === 'check') {
    const kind = q && q.get('kind'), role = q && q.get('role');
    send(ctx.res, 200, { kind, role, allowed: rolesFor(kind).indexOf(String(role || '')) >= 0, roles: rolesFor(kind) });
    return true;
  }
  if (method === 'GET') { send(ctx.res, 200, { rows: rows(), defaults: DEFAULT_ROLES }); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 8192); send(ctx.res, 200, setApprovers(b && b.kind, b && b.roles, u)); return true; }
  return false;
}

module.exports = { ensure, rows, rolesFor, setApprovers, canApprove, assertApprover, route, DEFAULT_ROLES, KNOWN_ROLES };
