'use strict';
// ============================================================================
// projaccess.js — UJ-PROJ-07 (تفويض بالنيابة) + UJ-PROJ-05 (عزل بيانات المشروع).
// المشكلة (٧): المشروع كان فيه فريق داخلي (project_members) بس مفيش «تفويض بالنيابة»:
//   عميل بيفوّض شخص يتابع المشروع عنه، بمدة وبصلاحيات محددة، ويتشال في أي وقت.
// المشكلة (٥): العزل لازم يبقى قاعدة واحدة مقروءة، مش شروط مبعترة في كل راوت.
// الحل: جدول project_delegates + دالتين حاكمتين: can() و assertCan()، وisolate() لتصفية أي قايمة.
//   التفويض بيسقط لوحده بانتهاء التاريخ أو بالإلغاء. مفيش تفويض لاعتماد مالي (money_view بس، مش approve).
//   GET  /api/projects/:code/delegates              قايمة التفويضات + حالتها
//   POST /api/projects/:code/delegates              { username, scopes[], from_date?, to_date?, note? }
//   POST /api/projects/:code/delegates/:id/revoke   { reason }
//   GET  /api/projects/:code/access?user=           صلاحيات مستخدم على المشروع
// ============================================================================
const D = require('./db');
const K = require('./compute');

const SCOPES = ['trips', 'money', 'tasks', 'requests', 'bols'];
const SCOPE_AR = { trips: 'النقلات', money: 'الفلوس', tasks: 'المهام', requests: 'الطلبات', bols: 'البوالص' };
const GRANT_ROLES = ['admin', 'executive', 'ops_mgr'];          // مين يفوّض بالنيابة (غير مدير المشروع نفسه)
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const day = (v) => String(v || '').slice(0, 10);
const today = () => K.todayISO();
const addDays = (d, n) => { const t = new Date(String(d) + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + (+n || 0)); return t.toISOString().slice(0, 10); };

D.db.exec(`CREATE TABLE IF NOT EXISTS project_delegates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project TEXT NOT NULL,
  username TEXT NOT NULL,
  delegate_name TEXT,
  scopes TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  granted_by TEXT,
  granted_at TEXT,
  revoked_by TEXT,
  revoked_at TEXT,
  revoke_reason TEXT,
  note TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS project_delegates_p ON project_delegates(project, username)');

function projectOf(code) { try { return D.db.prepare('SELECT code,name,client,manager FROM projects WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function userOf(username) { try { return D.db.prepare('SELECT username,name,role,party FROM users WHERE username=?').get(String(username || '')) || null; } catch (e) { return null; } }
const scopesOf = (s) => String(s || '').split(',').map((x) => x.trim()).filter((x) => SCOPES.includes(x));

function activeOn(row, on) {
  const d = day(on) || today();
  if (row.revoked_at) return false;
  return day(row.from_date) <= d && d <= day(row.to_date);
}

function grant(code, body, u) {
  const p = projectOf(code); if (!p) throw nf('المشروع ' + code + ' غير موجود');
  const isMgr = String(p.manager || '') && (String(p.manager) === String((u && u.username) || '') || String(p.manager) === String((u && u.name) || ''));
  if (!(u && require('./roles').roleIn(u, GRANT_ROLES)) && !isMgr) throw forbid('التفويض بالنيابة لمدير المشروع أو الإدارة');
  const username = String((body && body.username) || '').trim();
  if (!username) throw err('اكتب اسم المستخدم اللي هيتفوّض');
  if (String(username) === String((u && u.username) || '')) throw err('مايتفوّضش لنفسك');
  const target = userOf(username); if (!target) throw err('المستخدم ' + username + ' غير موجود');
  const scopes = Array.isArray(body && body.scopes) ? [...new Set(body.scopes.map(String))] : [];
  if (!scopes.length) throw err('اختار صلاحية واحدة على الأقل: ' + SCOPES.join(' · '));
  if (scopes.includes('approve')) throw err('مفيش تفويض لاعتماد مالي — التفويض للقراءة والمتابعة بس');
  const bad = scopes.filter((s) => !SCOPES.includes(s));
  if (bad.length) throw err('صلاحية غير معروفة: ' + bad.join(', ') + ' — المتاح: ' + SCOPES.join(' · '));
  const S = D.getSettings() || {};
  const defDays = +S.project_delegate_days > 0 ? +S.project_delegate_days : 30;
  const maxDays = +S.project_delegate_max_days > 0 ? +S.project_delegate_max_days : 365;
  const from = day(body && body.from_date) || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) throw err('تاريخ البداية يجب أن يكون YYYY-MM-DD');
  const to = day(body && body.to_date) || addDays(from, defDays);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) throw err('تاريخ النهاية يجب أن يكون YYYY-MM-DD');
  if (to < from) throw err('تاريخ النهاية قبل البداية');
  if (to > addDays(from, maxDays)) throw err('أقصى مدة للتفويض ' + maxDays + ' يوم (من الإعدادات)');
  const dup = D.db.prepare('SELECT * FROM project_delegates WHERE project=? AND username=? AND COALESCE(revoked_at,\'\')=\'\'').get(p.code, username);
  if (dup && activeOn(dup, from)) throw err('فيه تفويض ساري لنفس المستخدم على المشروع ده');
  const r = D.db.prepare('INSERT INTO project_delegates(project,username,delegate_name,scopes,from_date,to_date,granted_by,granted_at,note) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(p.code, username, target.name || username, scopes.join(','), from, to, (u && u.username) || null, D.now(), (body && body.note ? String(body.note).slice(0, 300) : null));
  try { D.audit((u && u.username) || 'system', 'project_delegate_grant', 'projects', p.code, { username, scopes, from, to }); } catch (e) { }
  return D.db.prepare('SELECT * FROM project_delegates WHERE id=?').get(Number(r.lastInsertRowid));
}

function revoke(code, id, body, u) {
  const row = D.db.prepare('SELECT * FROM project_delegates WHERE id=? AND project=?').get(+id, String(code || ''));
  if (!row) throw nf('التفويض غير موجود');
  if (row.revoked_at) return row;
  const why = String((body && body.reason) || '').trim();
  if (!why) throw err('اكتب سبب إلغاء التفويض');
  D.db.prepare('UPDATE project_delegates SET revoked_by=?, revoked_at=?, revoke_reason=? WHERE id=?').run((u && u.username) || null, D.now(), why.slice(0, 300), row.id);
  try { D.audit((u && u.username) || 'system', 'project_delegate_revoke', 'projects', String(code), { username: row.username, reason: why }); } catch (e) { }
  return D.db.prepare('SELECT * FROM project_delegates WHERE id=?').get(row.id);
}

function list(code, on) {
  const d = day(on) || today();
  return D.db.prepare('SELECT * FROM project_delegates WHERE project=? ORDER BY id DESC').all(String(code || ''))
    .map((r) => ({ id: r.id, project: r.project, username: r.username, name: r.delegate_name || r.username, scopes: scopesOf(r.scopes), scope_labels: scopesOf(r.scopes).map((s) => SCOPE_AR[s]), from: r.from_date, to: r.to_date, active: activeOn(r, d), revoked_at: r.revoked_at || null, granted_by: r.granted_by || '', note: r.note || '' }));
}

// صلاحيات المستخدم على المشروع في تاريخ معين (فاضي = مفيش تفويض)
function effective(code, username, on) {
  const rows = D.db.prepare('SELECT * FROM project_delegates WHERE project=? AND username=?').all(String(code || ''), String(username || ''));
  const act = rows.filter((r) => activeOn(r, on));
  if (!act.length) return { project: String(code), username: String(username), active: false, scopes: [] };
  const set = new Set(); for (const r of act) for (const s of scopesOf(r.scopes)) set.add(s);
  return { project: String(code), username: String(username), active: true, scopes: [...set], until: act.map((r) => r.to_date).sort().pop() };
}

function can(code, username, key) { const e = effective(code, username); return e.active && e.scopes.includes(String(key)); }

// الحارس: يرمي 403 لو المستخدم مش مدير المشروع ولا مفوّض بالصلاحية
function assertCan(u, code, key) {
  const p = projectOf(code); if (!p) throw nf('المشروع غير موجود');
  if (u && require('./roles').roleIn(u, GRANT_ROLES)) return true;
  if (String(p.manager || '') && String(p.manager) === String((u && u.username) || '')) return true;
  if (can(code, u && u.username, key)) return true;
  throw forbid('مالكش صلاحية «' + (SCOPE_AR[key] || key) + '» على المشروع ' + code);
}

// عزل أي قايمة على المشاريع المسموحة (المفتاح اللي فيه كود المشروع)
function isolate(rows, allowed, key) {
  const arr = Array.isArray(rows) ? rows : [];
  if (!allowed || !allowed.size) return arr;
  const k = key || 'project';
  return arr.filter((r) => allowed.has(String(r && r[k])));
}

// مشاريع الطرف: كل مشاريع العميل (البوابة مايشوفش غيرها)
function clientProjects(clientCode) {
  try { return D.db.prepare('SELECT code FROM projects WHERE client=?').all(String(clientCode || '')).map((r) => String(r.code)); } catch (e) { return []; }
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'projects' || !p[1]) return false;
  const code = decodeURIComponent(p[1]);
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET' && p[2] === 'delegates') { send(ctx.res, 200, { rows: list(code, ctx.url && ctx.url.searchParams.get('on')) }); return true; }
  if (method === 'GET' && p[2] === 'access') {
    const who2 = (ctx.url && ctx.url.searchParams.get('user')) || u.username;
    send(ctx.res, 200, Object.assign(effective(code, who2), { all_scopes: SCOPES, labels: SCOPE_AR })); return true;
  }
  if (method === 'POST' && p[2] === 'delegates' && p[3] && p[4] === 'revoke') { send(ctx.res, 200, revoke(code, p[3], await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'delegates') { send(ctx.res, 200, grant(code, await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { grant, revoke, list, effective, can, assertCan, isolate, clientProjects, route, SCOPES, SCOPE_AR };
