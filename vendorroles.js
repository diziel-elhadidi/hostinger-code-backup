'use strict';
// ============================================================================
// vendorroles.js — P40 · VENDOR-VS-MERCHANT-ROLE-SPLIT
//   الحساب الواحد ممكن يحمل دورين مستقلين: «مزود» (يقدّم خدمة/عرض سعر وعربية) و«تاجر»
//   (بيبيع منتجات من كتالوجه). لكل دور صلاحياته هو — صلاحيات التاجر مايفتحش شاشات المزود، والعكس.
//   ممنوع الحساب يفضل بلا أي دور: إزالة آخر دور مرفوضة.
//
//   GET  /api/vendor-admin/roles?user=        أدوار الحساب وصلاحيات كل دور
//   POST /api/vendor-admin/roles/assign       { user_id, party, role }
//   POST /api/vendor-admin/roles/remove       { user_id, party, role }
//   GET  /api/vendor-admin/roles/check?user=&perm=   هل الحساب عنده الصلاحية بأي دور
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'data'];
const ROLES = {
  supplier: { label: 'مزود', perms: ['quote', 'fleet', 'fuel_wallet', 'map', 'doc_requests', 'orders', 'invoices'] },   // UJ-GAP-04: طلبات وفواتير مزود الخدمة (مقفولة على دوره هو)
  merchant: { label: 'تاجر', perms: ['catalog', 'orders', 'invoices', 'map', 'stock', 'market'] },   // UJ-NEW-26: بند معتمد في كتالوجه = معروض في السوق
  buyer: { label: 'مشتري', perms: ['market'] },                                                     // UJ-NEW-26: بيشتري من السوق (طلب شراء على مسار المزود)
  insurer: { label: 'شركة تأمين', perms: ['policies', 'claims'] },                                   // UJ-VENDOR-19: نقلات مؤمَّن عليها + مطالبات، قراءة بس
};

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 80);

D.db.exec(`CREATE TABLE IF NOT EXISTS account_role_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  party TEXT NOT NULL,
  role TEXT NOT NULL,
  set_by TEXT,
  at TEXT,
  UNIQUE(user_id, party, role)
)`);

function userRow(id) { return D.db.prepare('SELECT id,username,role,party FROM users WHERE id=?').get(Number(id)) || null; }
function linksOf(userId) { return D.db.prepare('SELECT * FROM account_role_links WHERE user_id=? ORDER BY id').all(Number(userId)); }

function rolesOf(userId) {
  const rows = linksOf(userId);
  return rows.map((r) => ({ role: r.role, label: (ROLES[r.role] || {}).label || r.role, party: r.party, perms: (ROLES[r.role] || {}).perms || [] }));
}
function permsOfUser(userId) {
  const set = new Set();
  for (const r of linksOf(userId)) for (const p of ((ROLES[r.role] || {}).perms || [])) set.add(p);
  return [...set];
}

function assign(body, u) {
  if (!u || !STAFF.includes(u.role)) throw forbid('إدارة أدوار الحساب للإدارة أو مسؤول البيانات');
  const userId = Number(body && body.user_id), party = clip(body && body.party, 40), role = clip(body && body.role, 20);
  if (!userId) throw err('user_id مطلوب');
  if (!party) throw err('كود الطرف مطلوب');
  if (!ROLES[role]) throw err('الدور لازم يكون supplier أو merchant أو buyer أو insurer');
  if (!userRow(userId)) throw nf('حساب غير موجود: ' + userId);
  if (!D.db.prepare('SELECT 1 AS x FROM parties WHERE code=?').get(party)) throw nf('طرف غير موجود: ' + party);
  const cur = D.db.prepare('SELECT * FROM account_role_links WHERE user_id=? AND party=? AND role=?').get(userId, party, role);
  if (cur) return { ok: true, already: true, roles: rolesOf(userId) };
  D.db.prepare('INSERT INTO account_role_links(user_id,party,role,set_by,at) VALUES(?,?,?,?,?)').run(userId, party, role, u.username || null, D.now());
  try { D.audit(u.username || 'system', 'account_role_assign', 'users', String(userId), { party, role }); } catch (e) { }
  return { ok: true, roles: rolesOf(userId) };
}

function remove(body, u) {
  if (!u || !STAFF.includes(u.role)) throw forbid('إدارة أدوار الحساب للإدارة أو مسؤول البيانات');
  const userId = Number(body && body.user_id), party = clip(body && body.party, 40), role = clip(body && body.role, 20);
  if (!userId) throw err('user_id مطلوب');
  if (!ROLES[role]) throw err('الدور لازم يكون supplier أو merchant أو buyer أو insurer');
  const cur = D.db.prepare('SELECT * FROM account_role_links WHERE user_id=? AND party=? AND role=?').get(userId, party, role);
  if (!cur) throw nf('الحساب مش حامل الدور ده على الطرف ده');
  if (linksOf(userId).length <= 1) throw err('ممنوع: ده آخر دور للحساب — الحساب لازم يفضل له دور واحد على الأقل');
  D.db.prepare('DELETE FROM account_role_links WHERE id=?').run(cur.id);
  try { D.audit(u.username || 'system', 'account_role_remove', 'users', String(userId), { party, role }); } catch (e) { }
  return { ok: true, roles: rolesOf(userId) };
}

function allows(userId, perm) { return permsOfUser(userId).includes(perm); }

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'roles') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (method === 'GET' && p[2] === 'check') {
    const q = ctx.url && ctx.url.searchParams;
    const userId = Number(q && q.get('user')), perm = clip(q && q.get('perm'), 30);
    if (!userId || !perm) throw err('user و perm مطلوبين');
    if (!STAFF.includes(u.role) && Number(u.id) !== userId) throw forbid('فحص أدوار حساب تاني للإدارة');
    send(ctx.res, 200, { user_id: userId, perm, allowed: allows(userId, perm), roles: rolesOf(userId).map((x) => x.role) });
    return true;
  }
  if (method === 'GET') {
    const q = ctx.url && ctx.url.searchParams;
    const userId = Number(q && q.get('user')) || Number(u.id);
    if (!STAFF.includes(u.role) && Number(u.id) !== userId) throw forbid('أدوار حساب تاني للإدارة');
    const row = userRow(userId); if (!row) throw nf('حساب غير موجود');
    send(ctx.res, 200, { user_id: userId, username: row.username, roles: rolesOf(userId), perms: permsOfUser(userId) });
    return true;
  }
  if (method === 'POST' && p[2] === 'assign') { send(ctx.res, 200, assign(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'remove') { send(ctx.res, 200, remove(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, assign, remove, rolesOf, permsOfUser, allows, ROLES, STAFF };
