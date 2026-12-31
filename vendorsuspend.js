'use strict';
// ============================================================================
// vendorsuspend.js — P40 · VENDOR-SUSPEND: إيقاف/تعطيل مزود بسبب (API + صلاحية + إشعار + بوابة)
//
// اللي كان موجود: مورد (parties type='مورد') بحالة وحقول مستندات، واعتماد عام للموردين.
// اللي كان ناقص: مفيش أي مسار يوقف مورد، ومفيش سجل بسبب/مين/إمتى، ومفيش بوابة تمنع الموقوف.
//
//   GET  /api/vendor-admin/suspensions        قايمة الإيقافات (الفعّالة أو الكل)
//   POST /api/vendor-admin/suspensions        { party, reason }        إيقاف مزود بسبب إلزامي
//   POST /api/vendor-admin/suspensions/lift   { party, reason? }       رفع الإيقاف
//   GET  /api/vendor-admin/suspensions/check  ?party=SP-1              هل المزود موقوف
//
// VENDOR-SUSPEND-PERM: الإيقاف والرفع للإدارة بس (admin/executive) — المزود مايوقفش نفسه ولا غيره.
// VENDOR-SUSPEND-NOTIF: إشعار للمزود بالإيقاف وسببه (notify.party) — بيصمت لو المستخدم مش موجود.
// ============================================================================
const D = require('./db');

const ADMIN = ['admin', 'executive'];
const ACTIVE = 'موقوف', LIFTED = 'مرفوع';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_suspensions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  party_name TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT '${ACTIVE}',
  by_user TEXT,
  at TEXT,
  lifted_by TEXT,
  lifted_at TEXT,
  lift_reason TEXT,
  created_at TEXT,
  updated_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS vendor_suspensions_party ON vendor_suspensions(party, status)');

function partyRow(code) {
  const c = clip(code, 40);
  if (!c) return null;
  try { return D.db.prepare("SELECT code,name FROM parties WHERE code=?").get(c) || null; } catch (e) { return null; }
}

function activeOf(code) {
  const c = clip(code, 40);
  if (!c) return null;
  return D.db.prepare("SELECT * FROM vendor_suspensions WHERE party=? AND status=? ORDER BY id DESC LIMIT 1").get(c, ACTIVE) || null;
}

// بوابة: أي مسار مزود بيتنادى عليها. true = مسموح، false = موقوف.
function isSuspended(code) { return !!activeOf(code); }

// VENDOR-SUSPEND-GATE: بوابة الجلسة العامة — بتتنادى مرة واحدة بعد ما السيرفر يحل الجلسة، قبل أي مسار.
// المسموح للموقوف: الخروج وكلمة السر والنصوص القانونية والإشعارات الأساسية — عشان يقدر يخرج ويعرف سببه.
const GATE_ALLOW = ['logout', 'password', 'legal', 'terms', 'meta', 'version', 'health'];
function gateUser(u, p) {
  if (!u || u.role !== 'portal' || !u.party) return null;
  if (GATE_ALLOW.includes(String((p && p[0]) || ''))) return null;
  const s = activeOf(u.party);
  if (!s) return null;
  return { code: 'VENDOR_SUSPENDED', status: 403, party: u.party, error: 'تم إيقاف حساب المزود بسبب: ' + (s.reason || '') };
}

function list(onlyActive) {
  const sql = onlyActive
    ? "SELECT * FROM vendor_suspensions WHERE status=? ORDER BY id DESC"
    : 'SELECT * FROM vendor_suspensions ORDER BY id DESC';
  return onlyActive ? D.db.prepare(sql).all(ACTIVE) : D.db.prepare(sql).all();
}

function suspend(body, u) {
  if (!u || !ADMIN.includes(u.role)) throw forbid('إيقاف المزود للإدارة فقط');
  const code = clip(body && body.party, 40);
  const reason = clip(body && body.reason, 300);
  if (!code) throw err('كود المزود مطلوب');
  if (reason.length < 5) throw err('سبب الإيقاف إلزامي (٥ حروف على الأقل)');
  const p = partyRow(code);
  if (!p) throw nf('مزود غير موجود: ' + code);
  if (activeOf(code)) throw err('المزود موقوف بالفعل: ' + code);
  const now = D.now();
  D.db.prepare(`INSERT INTO vendor_suspensions(party,party_name,reason,status,by_user,at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?)`).run(code, p.name || null, reason, ACTIVE, u.username || u.name || null, now, now, now);
  const row = activeOf(code);
  try { require('./notify').party(code, 'تم إيقاف حسابك', 'تم إيقاف حساب المزود بسبب: ' + reason); } catch (e) { /* الإشعار مش شرط للنجاح */ }
  try { D.audit && D.audit('vendor_suspend', 'parties', code, { reason }); } catch (e) { }
  return row;
}

function lift(body, u) {
  if (!u || !ADMIN.includes(u.role)) throw forbid('رفع الإيقاف للإدارة فقط');
  const code = clip(body && body.party, 40);
  if (!code) throw err('كود المزود مطلوب');
  const row = activeOf(code);
  if (!row) throw nf('المزود مش موقوف: ' + code);
  const now = D.now();
  D.db.prepare('UPDATE vendor_suspensions SET status=?, lifted_by=?, lifted_at=?, lift_reason=?, updated_at=? WHERE id=?')
    .run(LIFTED, u.username || u.name || null, now, clip(body && body.reason, 300) || null, now, row.id);
  try { require('./notify').party(code, 'تم رفع الإيقاف', 'تم رفع الإيقاف عن حساب المزود'); } catch (e) { }
  return activeOf(code) || Object.assign({}, row, { status: LIFTED });
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'suspensions') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (method === 'GET' && !p[2]) {
    if (!ADMIN.includes(u.role)) throw forbid('قايمة الإيقافات للإدارة فقط');
    const q = ctx.url && ctx.url.searchParams;
    const all = !!(q && q.get('all'));
    send(ctx.res, 200, { rows: list(!all) });
    return true;
  }
  if (method === 'GET' && p[2] === 'check') {
    const q = ctx.url && ctx.url.searchParams;
    const party = q && q.get('party');
    if (!party) throw err('party مطلوب');
    send(ctx.res, 200, { party, suspended: isSuspended(party) });
    return true;
  }
  if (method === 'POST' && !p[2]) { send(ctx.res, 200, suspend(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'lift') { send(ctx.res, 200, lift(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, suspend, lift, list, activeOf, isSuspended, gateUser, GATE_ALLOW, ADMIN, ACTIVE, LIFTED };
