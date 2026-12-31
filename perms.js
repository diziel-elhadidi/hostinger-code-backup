'use strict';
// 2026-12-12: نظام صلاحيات واحد — جدول واحد ودالة واحدة. الشكل من finpermit: منح/سحب بإيد المالك،
// وكل صف له مين عمله وإلى إمتى. الشكل النهائي: مالك + تفويضات (قرار محمد ١:٥٩ص).
// الشاشة غير الموجودة في الجدول = مقفولة، وتظهر في تقرير «شاشات غير مسجلة» بدل أن تختفي بصمت.
const D = require('./db');

const ACTIONS = ['view', 'edit', 'approve'];

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS perm_grant (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,              -- owner | delegate
    username TEXT NOT NULL,
    screen TEXT NOT NULL,
    action TEXT NOT NULL,            -- view | edit | approve | *
    from_at TEXT,
    to_at TEXT,                      -- NULL = مفتوح
    granted_by TEXT,
    granted_at TEXT,
    revoked_at TEXT,
    reason TEXT
  )`);
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS perm_grant_u ON perm_grant(kind, username, screen, action) WHERE revoked_at IS NULL');
}
ensure();

const ownerNames = () => { try { return require('./backupx').ownerNames().map((x) => String(x).toLowerCase()); } catch (e) { return []; } };
const isOwner = (u) => { try { return !!u && ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { return false; } };
const today = () => require('./dzday').today();   // 2026-12-18: يوم القاهرة (dzday)

// الدالة الواحدة التي يسأل بها كل شيء
function can(user, screen, action) {
  const act = String(action || 'view').toLowerCase();
  if (!user) return false;
  if (isOwner(user)) return true;                       //   المالك: كل شيء
  // 2026-12-17 (قرار محمد 157148290): الأدمن بيشوف الفلوس ويراجع، والكتابة عليها بالـcaps زي أي حد.
  // القراءة مفتوحة له زي الأول؛ أفعال الكتابة على الكيانات المالية الستة محتاجة منحة صريحة.
  const _isRead = act === 'view' || act === 'read' || act === 'list';
  const _moneyWrite = !_isRead && require('./moneyroles').MONEY_ENTITIES.includes(String(screen || ''));
  if (String(user.role || '') === 'admin' && !_moneyWrite) return true;   // 2026-12-13: مدير النظام يشوف كل الأقسام
  const un = String(user.username || '').toLowerCase();
  if (!un || !screen) return false;
  // CAPS_WIRED: الحكم من الدالة الواحدة (caps.can). perm_grant بقت قراءة/أثر بس.
  return require('./caps').can(user, 'screen:' + String(screen) + ':' + act);
}

function grant({ actor, username, screen, action, to_at, reason }) {
  ensure();
  if (!isOwner(actor)) { const e = new Error('منح الصلاحيات بإيد المالك وحده.'); e.status = 403; e.code = 'PERM_OWNER_ONLY'; throw e; }
  const un = String(username || '').trim().toLowerCase(); if (!un) { const e = new Error('الحساب مطلوب'); e.status = 400; throw e; }
  const sc = String(screen || '').trim(); if (!sc) { const e = new Error('الشاشة مطلوبة'); e.status = 400; throw e; }
  const act = ACTIONS.includes(String(action || '').toLowerCase()) ? String(action).toLowerCase() : '*';
  // UJ-ORG-8 (2026-12-22): «من إيه» — الصلاحية القديمة الشغالة قبل السطر الجديد
  let _prevP = null; try { _prevP = D.db.prepare('SELECT to_at, granted_at FROM perm_grant WHERE revoked_at IS NULL AND kind=? AND lower(username)=? AND screen=? AND action=? ORDER BY id DESC LIMIT 1').get('delegate', un, sc, act) || null; } catch (e) { _prevP = null; }
  D.db.prepare('UPDATE perm_grant SET revoked_at=? WHERE revoked_at IS NULL AND kind=? AND lower(username)=? AND screen=? AND action=?')
    .run(new Date().toISOString(), 'delegate', un, sc, act);
  D.db.prepare(`INSERT INTO perm_grant(kind,username,screen,action,from_at,to_at,granted_by,granted_at,reason)
    VALUES('delegate',?,?,?,?,?,?,?,?)`).run(un, sc, act, today(), to_at || null, String(actor.username || ''), new Date().toISOString(), String(reason || '').slice(0, 300));
  try { D.audit(actor.username, 'perm_grant', 'perm_grant', un, { screen: sc, action: act, to_at: to_at || null, reason: String(reason || '').slice(0, 120), from: _prevP ? { to_at: _prevP.to_at, granted_at: _prevP.granted_at } : null, to: { to_at: to_at || null, granted_at: new Date().toISOString() } }); } catch (e) {}
  try { const C = require('./caps'); for (const ac of (act === '*' ? ACTIONS : [act])) C.grant({ subject: un, cap: 'screen:' + sc + ':' + ac, by: actor.username, until: to_at || null, note: 'perms.grant' }); } catch (e) {}
  D.bump();
  return { ok: true, username: un, screen: sc, action: act };
}

function revoke({ actor, username, screen, action, reason }) {
  ensure();
  if (!isOwner(actor)) { const e = new Error('سحب الصلاحيات بإيد المالك وحده.'); e.status = 403; e.code = 'PERM_OWNER_ONLY'; throw e; }
  const un = String(username || '').trim().toLowerCase(); const sc = String(screen || '').trim();
  const act = String(action || '*').toLowerCase();
  const r = D.db.prepare('UPDATE perm_grant SET revoked_at=?, reason=COALESCE(?,reason) WHERE revoked_at IS NULL AND kind=? AND lower(username)=? AND screen=? AND action=?')
    .run(new Date().toISOString(), String(reason || '').slice(0, 300) || null, 'delegate', un, sc, act);
  try { D.audit(actor.username, 'perm_revoke', 'perm_grant', un, { screen: sc, action: act, changed: r.changes }); } catch (e) {}
  try { const C = require('./caps'); for (const ac of (act === '*' ? ACTIONS : [act])) C.revoke({ subject: un, cap: 'screen:' + sc + ':' + ac, by: actor.username, reason: reason }); } catch (e) {}
  D.bump();
  return { ok: true, changed: r.changes };
}

function list() {
  ensure();
  return D.db.prepare('SELECT * FROM perm_grant WHERE revoked_at IS NULL ORDER BY kind DESC, username, screen, action').all();
}

// الشاشات المسجلة = التي لها صف واحد على الأقل. والباقي يُقفل ويُبلَّغ.
function unregistered(screens) {
  const known = new Set(D.db.prepare('SELECT DISTINCT screen FROM perm_grant WHERE revoked_at IS NULL').all().map((r) => r.screen));
  return (screens || []).filter((s) => !known.has(s));
}

function seedOwner(screens) {
  ensure();
  const who = ownerNames()[0] || 'elhadidi';
  const ins = D.db.prepare(`INSERT INTO perm_grant(kind,username,screen,action,from_at,granted_by,granted_at,reason)
    VALUES('owner',?,?,'*',?,?,?,?)`);
  let n = 0;
  for (const s of screens || []) {
    const ex = D.db.prepare("SELECT id FROM perm_grant WHERE kind='owner' AND lower(username)=? AND screen=? AND revoked_at IS NULL").get(who, s);
    if (ex) continue;
    ins.run(who, s, today(), who, new Date().toISOString(), 'ترحيل: كل شاشة للمالك (قرار محمد ١٢ ديسمبر)');
    n++;
  }
  if (n) D.bump();
  return n;
}


// PERM-MATRIX (٣١ ديسمبر ٢٠٢٦، أمر main): شاشة «مصفوفة الصلاحيات» في public/adv.js كانت بتندي
// /api/permissions و/permissions/reset ومالهمش راوت ⇒ ٤٠٤. الراوت هنا **فوق نفس الجداول**:
// القراءة من caps (نفس اللي can() بيقرا منه) والكتابة عبر grant/revoke في الملف ده — مفيش نموذج تالت.
// المنح في النظام ده **لحساب** مش لدور، فالشاشة بتعرض الحسابات (mode='users') بصدق بدل ما تدّعي أدوار.
const MATRIX_ACTIONS = [
  { key: 'view', label: 'عرض' }, { key: 'edit', label: 'تعديل' }, { key: 'approve', label: 'اعتماد' },
  { key: 'del', label: 'حذف', default: [] },
];
function matrixSubjects() {
  try {
    return D.db.prepare("SELECT username, name, role FROM users WHERE COALESCE(active,1)=1 ORDER BY role, username").all()
      .map((r) => ({ key: String(r.username || '').toLowerCase(), label: (r.name || r.username) + (r.role ? ' — ' + r.role : '') }));
  } catch (e) { return []; }
}
function matrixScreens() {
  try {
    const M = require('./meta');
    return Object.keys(M.entities || {}).filter((k) => !(M.entities[k] || {}).hidden).map((k) => ({ key: k, title: (M.entities[k] || {}).l || k }));
  } catch (e) { return []; }
}
function capsOf(screen, action) {
  try {
    return D.db.prepare("SELECT subject FROM caps WHERE cap=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>=?)").all('screen:' + screen + ':' + action, new Date().toISOString()).map((r) => String(r.subject || '').toLowerCase());
  } catch (e) { return []; }
}
function permissionsMatrix() {
  ensure();
  const subjects = matrixSubjects();
  const screens = matrixScreens();
  const entities = screens.map((e) => {
    const actions = {};
    for (const a of MATRIX_ACTIONS) {
      const roles = capsOf(e.key, a.key);
      actions[a.key] = { roles, default: a.default || [] };
    }
    return { key: e.key, title: e.title, actions, changed: MATRIX_ACTIONS.some((a) => capsOf(e.key, a.key).length > 0), locked: false };
  });
  return { mode: 'users', note: 'المنح في النظام لحساب مش لدور — القايمة دي الحسابات الفعلية اللي عليها المنح.', roles: subjects, actions: MATRIX_ACTIONS, entities };
}
function setPermissions({ actor, entity, action, roles }) {
  ensure();
  if (!isOwner(actor)) { const e = new Error('مصفوفة الصلاحيات للمالك وحده.'); e.status = 403; e.code = 'PERM_OWNER_ONLY'; throw e; }
  const sc = String(entity || '').trim(), act = String(action || '').trim();
  if (!sc || !MATRIX_ACTIONS.some((a) => a.key === act)) { const e = new Error('الشاشة أو نوع الصلاحية غير معروف'); e.status = 400; throw e; }
  if (act === 'del') { const e = new Error('الحذف ما بيتوسّعش من الشاشة دي.'); e.status = 400; throw e; }
  const want = new Set((Array.isArray(roles) ? roles : []).map((x) => String(x || '').toLowerCase()).filter(Boolean));
  const have = new Set(capsOf(sc, act));
  let granted = 0, revoked = 0;
  for (const un of want) if (!have.has(un)) { grant({ actor, username: un, screen: sc, action: act, reason: 'مصفوفة الصلاحيات' }); granted++; }
  for (const un of have) if (!want.has(un)) { revoke({ actor, username: un, screen: sc, action: act, reason: 'مصفوفة الصلاحيات' }); revoked++; }
  return { ok: true, entity: sc, action: act, granted, revoked, roles: [...want] };
}
function resetPermissions({ actor, entity }) {
  ensure();
  if (!isOwner(actor)) { const e = new Error('مصفوفة الصلاحيات للمالك وحده.'); e.status = 403; e.code = 'PERM_OWNER_ONLY'; throw e; }
  const sc = String(entity || '').trim();
  if (!sc) { const e = new Error('الشاشة مطلوبة'); e.status = 400; throw e; }
  let n = 0;
  for (const a of MATRIX_ACTIONS) for (const un of capsOf(sc, a.key)) { revoke({ actor, username: un, screen: sc, action: a.key, reason: 'رجوع للافتراضي' }); n++; }
  try { D.audit(actor.username, 'perm_reset', 'caps', sc, { revoked: n }); } catch (e) { }
  return { ok: true, entity: sc, revoked: n };
}

function route(ctx) { return routeInner(ctx).catch((e) => { const st = (e && Number.isInteger(e.status) && e.status >= 400 && e.status < 600) ? e.status : 500; try { ctx.send(ctx.res, st, { error: String((e && e.message) || 'PERM_ERROR'), code: (e && e.code) || null }); } catch (x) {} return true; }); }
async function routeInner({ req, res, p, method, u, send, readBody, forbid, bad }) {
  // PERM-MATRIX: /api/permissions — نفس الجداول، من غير نموذج تالت
  if (p[0] === 'permissions') {
    ensure();
    if (!u) return send(res, 401, { error: 'سجّل الدخول' }), true;
    if (p.length === 1 && method === 'GET') {
      const m = permissionsMatrix();
      return send(res, 200, Object.assign(m, { can_edit: isOwner(u), supers: ownerNames().map((x) => ({ username: x, name: x })) })), true;
    }
    if (p.length === 1 && method === 'PUT') {
      const b2 = await readBody(req);
      try { return send(res, 200, setPermissions({ actor: u, entity: b2.entity, action: b2.action, roles: b2.roles })), true; }
      catch (e) { if (e && e.status === 403) throw forbid(e.message); throw bad(e.message); }
    }
    if (p[1] === 'reset' && method === 'POST') {
      const b2 = await readBody(req);
      try { return send(res, 200, resetPermissions({ actor: u, entity: b2.entity })), true; }
      catch (e) { if (e && e.status === 403) throw forbid(e.message); throw bad(e.message); }
    }
    return false;
  }
  if (p[0] !== 'perm-grants') return false;
  ensure();
  if (!u) return send(res, 401, { error: 'سجّل الدخول' }), true;
  const fail = (e) => { if (e && e.status) throw (e.status === 403 ? forbid(e.message) : bad(e.message)); throw e; };
  if (p.length === 1 && method === 'GET') {
    if (!isOwner(u)) throw forbid('قايمة الصلاحيات للمالك وحده.');
    return send(res, 200, { grants: list(), can: { owner: isOwner(u) } }), true;
  }
  if (p[1] === 'grant' && method === 'POST') { const b = await readBody(req); try { return send(res, 200, grant({ actor: u, username: b.username, screen: b.screen, action: b.action, to_at: b.to_at, reason: b.reason })), true; } catch (e) { fail(e); } }
  if (p[1] === 'revoke' && method === 'POST') { const b = await readBody(req); try { return send(res, 200, revoke({ actor: u, username: b.username, screen: b.screen, action: b.action, reason: b.reason })), true; } catch (e) { fail(e); } }
  return false;
}


// 2026-12-12 (قرار محمد ٢:١٦ص): ١١ قسمًا بالنص، والأقسام صفوف في القاعدة لا ثابت في الكود.
// «إدارة المستخدمين» تتفرّع لثلاثة. و«المميزات» معلّقة (لا قسم معروف ولا صفحة) — لا تُزرع كقسم.
const DEPT_SEED = [
  ['system','النظام',null],
  ['admin','الإدارة',null],
  ['features','المميزات',null],
  ['audit','التدقيق',null],
  ['it','IT',null],
  ['it_sec','أمن المعلومات وحماية البيانات','it'],
  ['it_secrets','سجل الأسرار','it_sec'],
  ['marketing','التسويق',null],
  ['marketing_social','السوشيال ميديا','marketing'],
  ['content','المحتوى',null],
  ['content_assets','مكتبة الأصول',null],
  ['sales','المبيعات',null],
  ['operations','التشغيل',null],
  ['accounting','الحسابات',null],
  ['users','إدارة المستخدمين',null],
  ['users_agents','الوكلاء','users'],
  ['users_owners','الملاك','users'],
  ['users_drivers','السائقين','users'],
  ['hr','الموارد البشرية',null],
  ['fleet','الأسطول والصيانة',null],
  ['safety','السلامة والحوادث',null],
  ['legal','القانوني والعقود',null],
  ['support','خدمة العملاء والشكاوى',null],
  ['procurement','المشتريات والموردين',null],
  ['quality','الجودة والامتثال',null],
  ['assistant','المساعد الذكي',null],
  ['ai_agents','وكلاء الذكاء الاصطناعي',null],
];
function ensureDept() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS dept (
    key TEXT PRIMARY KEY, label TEXT NOT NULL, parent TEXT, active INTEGER DEFAULT 1,
    created_at TEXT, note TEXT)`);
  return true;
}
// PERMS-SEEDDEPT-BY (٣١ ديسمبر ٢٠٢٦): البلوك اللي بيمسح الأقسام الزيادة كان بياخد `by: u && u.username`
// و`u` مش في نطاق seedDepts ⇒ ReferenceError جوه try ⇒ المسح والأرشفة ماكانوش بيتمّوا أبدًا (بيتبلع صامت).
function seedDepts(by) {
  ensureDept();
  const ins = D.db.prepare("INSERT INTO dept(key,label,parent,active,created_at,note) VALUES(?,?,?,1,?,?) ON CONFLICT(key) DO UPDATE SET label=excluded.label, parent=excluded.parent");
  let n = 0;
  for (const [k, l, p] of DEPT_SEED) { ins.run(k, l, p, new Date().toISOString(), 'قرار محمد ١٢ ديسمبر — ١٧ قسم + ٣ فروع'); n++; }
  // 2026-12-12: أي صف في dept ليس في القائمة المعتمدة يُزال — القائمة هذه هي القرار، بشرط ألا يكون مستخدمًا
  try {
    const ph = DEPT_SEED.map(() => '?').join(',');
    const extra = D.db.prepare('SELECT key FROM dept WHERE key NOT IN (' + ph + ')').all(...DEPT_SEED.map((r) => r[0]));
    for (const r of extra) {
      let used = 0;
      for (const t of ['dept_staff', 'dept_decisions']) { try { used += (D.db.prepare('SELECT count(*) c FROM ' + t + ' WHERE dept=?').get(r.key) || {}).c || 0; } catch (e) {} }
      if (used) continue;
      D.db.prepare('DELETE FROM dept WHERE key=?').run(r.key);
    }
  } catch (e) {}
  // 2026-12-12: الترتيب هو ترتيب القايمة المعتمدة — الجدول صغير (٢٤ صف) ومفيش FK عليه، فبنعيد بناءه بترتيب القايمة
  try {
    const cur = D.db.prepare('SELECT key FROM dept ORDER BY rowid').all().map((r) => r.key);
    const want = DEPT_SEED.map((r) => r[0]);
    if (cur.join(',') !== want.join(',')) {
      const byKey = Object.fromEntries(D.db.prepare('SELECT * FROM dept').all().map((r) => [r.key, r]));
      D.db.exec('BEGIN');
      try {
        D.wipeTable('dept', { reason: 'مسح جدول الأقسام بالكامل من شاشة الصلاحيات', by: (by && by.username) || 'system' });
        const ins2 = D.db.prepare('INSERT INTO dept(key,label,parent,active,created_at,note) VALUES(?,?,?,?,?,?)');
        for (const [k, l, par] of DEPT_SEED) { const o = byKey[k] || {}; ins2.run(k, l, par, o.active == null ? 1 : o.active, o.created_at || new Date().toISOString(), o.note || ''); }
        D.db.exec('COMMIT');
      } catch (e) { try { D.db.exec('ROLLBACK'); } catch (e2) {} }
    }
  } catch (e) {}
  D.bump();
  return n;
}

// 2026-12-18 (قرار main، بند 253/254/255/256/258): شاشات الأدوار الأربعة الجديدة + حدودها.
// بيانات + دالة بس — مفيش تغيير على صلاحيات أي دور موجود، ومفيش منح تلقائي لحد.
const ROLE_SCREENS = {
  followup: { title: 'مسؤول المتابعة', screens: ['followups', 'clients', 'leads'], money: false, amounts: false, accounts: false, pii: false },
  reports:  { title: 'مسؤول التقارير', screens: ['reports', 'tasks', 'operations'], money: false, amounts: false, accounts: false, pii: false },
  office:   { title: 'مساعدة المكتب', screens: ['tasks', 'docs', 'notes'], money: false, amounts: false, accounts: false, pii: false },
  infosec:  { title: 'مديرة أمن المعلومات', screens: ['audit', 'sessions', 'devices', 'security'], money: false, amounts: false, accounts: true, pii: false },
};
function roleScreens(role) { return (ROLE_SCREENS[String(role || '')] || { screens: [] }).screens.slice(); }
function roleLimits(role) {
  const d = ROLE_SCREENS[String(role || '')];
  if (!d) return null;
  return { money: !!d.money, amounts: !!d.amounts, accounts: !!d.accounts, pii: !!d.pii };
}

function depts() { ensureDept(); return D.db.prepare('SELECT key,label,parent,active FROM dept ORDER BY rowid').all(); }
module.exports = { can, grant, revoke, list, ensure, isOwner, unregistered, seedOwner, ACTIONS, route, seedDepts, depts, ROLE_SCREENS, roleScreens, roleLimits, permissionsMatrix, setPermissions, resetPermissions, MATRIX_ACTIONS };
