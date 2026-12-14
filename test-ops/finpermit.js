'use strict';
// سلّم التوثيق للصلاحيات المالية (قاعدة المالك عبر Main 2026-12-06):
//   (1) الحساب موجود ونشط ودوره من أدوار الصلاحية، (2) التحقق بخطوتين مفعّل لحظيًا،
//   (3) اعتماد المالك بالاسم (صف منح ساري في fin_permits)، (4) السحب فوري ومسجل في التدقيق.
// منع افتراضي: مفيش صلاحية مالية بدون صف منح. حسابات المراجعة ممنوعة تمامًا.
// كل النصوص الظاهرة من ملف واحد: finpermit-texts.json (كود -> نص).
const fs = require('node:fs'), path = require('node:path');
const D = require('./db');

const TEXTS_FILE = path.join(D.DATA_DIR, 'finpermit-texts.json');
function texts() { try { const j = JSON.parse(fs.readFileSync(TEXTS_FILE, 'utf8')); return (j && typeof j === 'object') ? j : {}; } catch (e) { return {}; } }
function t(code) { const s = texts()[code]; return typeof s === 'string' && s ? s : code; }

const CAPS = { paylink: 'paylink', installments: 'installments', custody: 'custody', credit: 'credit', cheques: 'cheques', payments: 'payments' };
const ALL = 'all';

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS fin_permits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    capability TEXT NOT NULL,
    granted_by TEXT,
    granted_at TEXT NOT NULL,
    reason TEXT,
    revoked_by TEXT,
    revoked_at TEXT,
    revoke_reason TEXT,
    active INTEGER NOT NULL DEFAULT 1);`);
  D.db.exec('CREATE INDEX IF NOT EXISTS fin_permits_u ON fin_permits(username, capability, active)');
}

function err(status, code) { const e = new Error(t(code)); e.status = status; e.code = code; return e; }

let _cols = null;
function userCols() {
  if (!_cols) {
    const c = D.db.prepare("SELECT name FROM pragma_table_info('users')").all().map(r => r.name);
    _cols = { review: c.includes('review_account'), totp: c.includes('totp_enabled') };
  }
  return _cols;
}
function userSel() {
  const c = userCols();
  return 'SELECT id,username,role,active' + (c.review ? ',review_account' : ',0 AS review_account') + (c.totp ? ',totp_enabled' : ',0 AS totp_enabled') + ' FROM users WHERE ';
}
const isReview = (row) => !!(row && (row.review_account || /^review\./i.test(String(row.username || ''))));

function roleAllowed(row, cap) {
  const S = D.getSettings() || {};
  const key = 'fin_roles_' + cap;
  const def = cap === 'paylink' ? ['admin', 'executive', 'accountant', 'fin_mgr']
    : cap === 'installments' ? ['admin', 'executive', 'accountant', 'fin_mgr']
      : cap === 'custody' ? ['admin', 'executive', 'accountant', 'fin_mgr']
        : ['admin', 'executive', 'accountant', 'fin_mgr'];
  const list = Array.isArray(S[key]) ? S[key] : def;
  // 2026-12-10: الدور المطبَّع مش الخام — acc_mgr بيتحوّل accountant+lead، وops_mgr بيتحوّل operations+lead
  let nr = row; try { nr = require('./scope').norm(Object.assign({}, row)); } catch (e) { nr = row; }
  return list.includes(String(nr.role || '')) || list.includes(String(nr.role_full || ''));
}

function permitRow(username, cap) {
  return D.db.prepare('SELECT * FROM fin_permits WHERE LOWER(username)=? AND active=1 AND (capability=? OR capability=?) ORDER BY (capability=?) DESC LIMIT 1')
    .get(String(username || '').toLowerCase(), cap, ALL, cap) || null;
}

function check(u, cap) {
  ensure();
  const row = u && u.id ? D.db.prepare(userSel() + 'id=?').get(u.id) : null;
  if (!row || !row.active) throw err(403, 'FIN_ACCOUNT');
  if (isReview(row)) throw err(403, 'FIN_REVIEW');
  let _roleOK = roleAllowed(row, cap);
  if (!_roleOK) {   // DEC-045 (2026-12-13): مدير التشغيل معتمِد مالي بمنح صريح — المنح في fin_permits والسقف في expensecap، والـ2FA بيفضل شرط
    try { const R = require('./roles').view(row); const lead = String(row.role || '').toLowerCase() === 'ops_mgr' || (R && R.lead && R.role === 'operations'); if (lead && permitRow(row.username, cap)) { _roleOK = true; D.audit(row.username, 'fin_perm_lead_allow', 'fin_permits', cap, { role: String(row.role || ''), via: 'DEC-045 grant' }); } } catch (e) {}
  }
  if (!_roleOK) throw err(403, 'FIN_ROLE');
  if (!row.totp_enabled) { D.audit(row.username, 'fin_perm_denied', 'fin_permits', cap, { why: 'no_totp' }); throw err(403, 'FIN_TOTP'); }
  const p = permitRow(row.username, cap);
  if (!p) { D.audit(row.username, 'fin_perm_denied', 'fin_permits', cap, { why: 'no_approval' }); throw err(403, 'FIN_NO_APPROVAL'); }
  return { ok: true, username: row.username, capability: cap, permit: p };
}

function grantedBy(username) {
  return D.db.prepare("SELECT capability, granted_by, granted_at, reason FROM fin_permits WHERE LOWER(username)=? AND active=1 ORDER BY capability").all(String(username || '').toLowerCase());
}

// قرار محمد 2026-12-11 (حسب الباتش الوارد): منح/سحب الصلاحية المالية بإيد المالك وحده.
const isOwner = (u) => { try { return !!u && require('./backupx').isOwner(u); } catch (e) { return false; } };
const owners = () => { try { return require('./backupx').ownerNames() || []; } catch (e) { return []; } };   // 2026-12-11: تمييز «مفيش مالك معرّف» عن «إنت مش المالك»

function grant({ actor, username, capability, reason }) {
  ensure();
  if (!actor || actor.role !== 'admin') throw err(403, 'FIN_ADMIN_ONLY');
  if (!owners().length) throw err(403, 'FIN_NO_OWNER');
  if (!isOwner(actor)) throw err(403, 'FIN_OWNER_ONLY');
  const target = D.db.prepare(userSel() + 'LOWER(username)=?').get(String(username || '').toLowerCase());
  if (!target || !target.active) throw err(404, 'FIN_ACCOUNT');
  if (isReview(target)) throw err(403, 'FIN_REVIEW');
  const cap = String(capability || '').toLowerCase();
  if (cap !== ALL && !CAPS[cap]) throw err(400, 'FIN_ROLE');
  const why = String(reason || '').trim();
  if (!why) throw err(400, 'FIN_REASON');
  const dup = D.db.prepare('SELECT id FROM fin_permits WHERE LOWER(username)=? AND capability=? AND active=1').get(target.username.toLowerCase(), cap);
  if (dup) throw err(400, 'FIN_ALREADY');
  D.db.prepare('INSERT INTO fin_permits(username,capability,granted_by,granted_at,reason,active) VALUES(?,?,?,?,?,1)')
    .run(target.username, cap, actor.username, new Date().toISOString(), why.slice(0, 300));
  D.audit(actor.username, 'fin_perm_grant', 'fin_permits', target.username, { capability: cap, reason: why.slice(0, 300) });
  return { ok: true, username: target.username, capability: cap, granted: grantedBy(target.username) };
}

function revoke({ actor, username, capability, reason }) {
  ensure();
  if (!actor || actor.role !== 'admin') throw err(403, 'FIN_ADMIN_ONLY');
  if (!owners().length) throw err(403, 'FIN_NO_OWNER');
  if (!isOwner(actor)) throw err(403, 'FIN_OWNER_ONLY');
  const why = String(reason || '').trim();
  if (!why) throw err(400, 'FIN_REASON');
  const cap = String(capability || '').toLowerCase();
  const row = D.db.prepare('SELECT * FROM fin_permits WHERE LOWER(username)=? AND capability=? AND active=1').get(String(username || '').toLowerCase(), cap);
  if (!row) throw err(404, 'FIN_NOT_GRANTED');
  D.db.prepare('UPDATE fin_permits SET active=0, revoked_by=?, revoked_at=?, revoke_reason=? WHERE id=?')
    .run(actor.username, new Date().toISOString(), why.slice(0, 300), row.id);
  D.audit(actor.username, 'fin_perm_revoke', 'fin_permits', String(username), { capability: cap, reason: why.slice(0, 300) });
  return { ok: true, username: String(username), capability: cap, revoked: true };
}

async function routeInner({ req, res, p, method, u, send, readBody }) {
  if (p[0] !== 'fin-permits') return false;
  ensure();
  if (!u) return send(res, 401, { error: t('FIN_ACCOUNT') }), true;   // 2026-12-10: كان throw err() وبيرجع 500 للزائر لأن المعالج بيمشي على HttpErr بس
  if (p.length === 1 && method === 'GET') {
    { const SC = require('./scope'), MF = require('./meta').FINANCE;   // 2026-12-10: قايمة التصاريح خريطة نفوذ — للمالية والإدارة بس
      if (!(SC.moneyBoss(u) || MF.includes(u.role))) return send(res, 403, { error: 'تصاريح المالية للحسابات والإدارة فقط' }), true; }
    const rows = D.db.prepare('SELECT username,capability,granted_by,granted_at,reason,revoked_by,revoked_at,revoke_reason,active FROM fin_permits ORDER BY username,capability').all();
    return send(res, 200, { permits: rows }), true;
  }
  if (p.length === 2 && p[1] === 'grant' && method === 'POST') {
    const b = await readBody(req);
    return send(res, 200, grant({ actor: u, username: b.username, capability: b.capability, reason: b.reason })), true;
  }
  if (p.length === 2 && p[1] === 'revoke' && method === 'POST') {
    const b = await readBody(req);
    return send(res, 200, revoke({ actor: u, username: b.username, capability: b.capability, reason: b.reason })), true;
  }
  return false;
}

// 2026-12-09: أي خطأ هنا كان بيرجع 500 «خطأ داخلي» بدل 401/403، والطلب المجهول كان بيوصل للموديول قبل بوابة الدخول
async function route(ctx) {
  if (!ctx || !ctx.p || ctx.p[0] !== 'fin-permits') return false;
  if (!ctx.u) return false;   // مش مسجّل: نسيبه لبوابة الدخول العامة ترد 401
  try { return await routeInner(ctx); }
  catch (e) {
    const st = (e && Number.isInteger(e.status) && e.status >= 400 && e.status < 600) ? e.status : 500;
    try { ctx.send(ctx.res, st, { error: String((e && e.message) || 'FIN_ERROR'), code: (e && e.code) || null }); } catch (x) { }
    return true;
  }
}

module.exports = { check, grant, revoke, grantedBy, ensure, route, t, texts, TEXTS_FILE, CAPS, ALL };
