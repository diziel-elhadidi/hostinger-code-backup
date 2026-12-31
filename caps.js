'use strict';
// ============================================================================
// caps.js — جدول واحد ودالة واحدة للصلاحيات (قرار محمد 2026-12-12 عبر Main).
// كل شاشة/قدرة = سطر واحد في جدول caps. لا ثابت في الكود، ولا حارس في كل ملف.
// دور واحد الآن: المالك. أي أحد آخر يأخذ قدرة بتفويض صف في نفس الجدول (مَن، على ماذا، إلى متى، ومَن أنشأه).
// السحب بأثر فوري: can() يقرأ الحالة الحالية كل مرة، لا كاش.
// ============================================================================
const D = require('./db');
const M = require('./meta');

const nowISO = () => new Date().toISOString();

D.db.exec(`CREATE TABLE IF NOT EXISTS caps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL,            -- اسم المستخدم
  cap TEXT NOT NULL,                -- screen:<key>:view|edit|approve · it:<section> · fin:<capability> · portal:<perm>
  granted_by TEXT,
  granted_at TEXT NOT NULL,
  expires_at TEXT,                  -- NULL = مفتوح
  revoked_at TEXT,
  revoked_by TEXT,
  note TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS caps_subject ON caps(subject, cap)');

const ACTIONS = ['view', 'edit', 'approve'];

// ---- السجل: كل القدرات المعروفة، من مكان واحد ----
function registry() {
  const out = [];
  try {
    for (const k of Object.keys(M.entities || {})) for (const a of ACTIONS) out.push({ cap: `screen:${k}:${a}`, label: `${(M.entities[k] || {}).title || k} — ${a}`, group: 'شاشات' });
  } catch (e) {}
  try {
    const IT = require('./itperms');
    for (const [k, l] of Object.entries(IT.SECTIONS || {})) out.push({ cap: `it:${k}`, label: l, group: 'تقنية' });
  } catch (e) {}
  try {
    const FP = require('./finpermit');
    for (const [k, l] of Object.entries(FP.texts ? (FP.texts() || {}) : {})) out.push({ cap: `fin:${k}`, label: String(l), group: 'مالية' });
    if (!out.some((x) => x.group === 'مالية')) for (const k of Object.keys(FP.CAPS || {})) out.push({ cap: `fin:${k}`, label: k, group: 'مالية' });
  } catch (e) {}
  // بند 173 (١٨ ديسمبر ٢٠٢٦): صلاحية مستقلة لتعديل الشروط — مش ضمن حق الإعدادات العام
  out.push({ cap: 'terms_edit', label: 'تعديل شروط النقل والبوليصة (terms_edit)', group: 'عقود وشروط' });
  // UI-114: الموافقة التانية على حساب صرف مالك العربية — صلاحية شخصية، المالك وحده يمنحها لشخص بالاسم
  try { const OA = require('./ownacct'); out.push({ cap: OA.CAP, label: OA.CAP_LABEL, group: 'مالية' }); } catch (e) { }
  // أمر-٢٧٧: استثناء بوابة الدفع — صلاحية شخصية، المالك وحده يمنحها لشخص بالاسم
  try { const GO = require('./gateoverride'); out.push({ cap: GO.CAP, label: GO.LABEL, group: 'مالية' }); } catch (e) { }
  try {
    const PT = require('./portal');
    for (const [k, l] of Object.entries(PT.PERM_LABELS || {})) out.push({ cap: `portal:${k}`, label: l, group: 'بوابة العملاء' });
  } catch (e) {}
  return out;
}

function isOwner(u) {
  try { return require('./backupx').isOwner(u); } catch (e) { return false; }
}

// ---- الدالة الوحيدة ----
function can(u, cap) {
  if (!u || !cap) return false;
  if (isOwner(u)) return true;                       // المالك: كل شيء، من غير صفوف
  const sub = String(u.username || '').toLowerCase();
  if (!sub) return false;
  const row = D.db.prepare(
    "SELECT 1 FROM caps WHERE subject=? AND cap=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) LIMIT 1"
  ).get(sub, String(cap), nowISO());
  return !!row;
}

function grant({ subject, cap, by, until, note }) {
  const s = String(subject || '').trim().toLowerCase();
  const c = String(cap || '').trim();
  if (!s || !c) throw new Error('التفويض يحتاج مَن وعلى ماذا');
  // UJ-ADMIN-03 · DEF-347 (٣١ ديسمبر ٢٠٢٦): «ولا أحد يمنح صلاحية لا يملكها».
  //   كان المنح مفتوح لأي `by` — دلوقتي القرار من permguard (المالك دايمًا، وغيره لازم شايل القدرة).
  if (by) { const g = require('./permguard').grantAllowed(by, c); if (!g.ok) { const e = new Error(g.message); e.status = 403; e.code = g.code; throw e; }
    if (g.via === 'actor_unknown') { try { D.audit(by, 'cap_grant_actor_unknown', 'caps', s, { cap: c }); } catch (e2) { } } }
  // UJ-ORG-8 (2026-12-22): السجل بيسجل «من إيه» كمان — المنحة القديمة الشغالة قبل السطر الجديد (لازم قبل الإدخال)
  let _prev = null; try { _prev = D.db.prepare("SELECT granted_at, expires_at FROM caps WHERE subject=? AND cap=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1").get(s, c, nowISO()) || null; } catch (e) { _prev = null; }
  D.db.prepare('INSERT INTO caps(subject,cap,granted_by,granted_at,expires_at,note) VALUES(?,?,?,?,?,?)')
    .run(s, c, by || null, nowISO(), until || null, note || null);
  try { D.audit(by || 'النظام', 'cap_grant', 'caps', s, { cap: c, until: until || null, from: _prev ? { granted_at: _prev.granted_at, expires_at: _prev.expires_at } : null, to: { granted_at: nowISO(), expires_at: until || null } }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return true;
}

function revoke({ subject, cap, by, reason }) {
  const s = String(subject || '').trim().toLowerCase();
  const c = String(cap || '').trim();
  // UJ-ADMIN-03 · DEF-347: «الأدمن لا يُزال من أي قائمة» — ولا المالك.
  { const r = require('./permguard').revokeAllowed(s); if (!r.ok) { const e = new Error(r.message); e.status = 403; e.code = r.code; throw e; } }
  const r = D.db.prepare('UPDATE caps SET revoked_at=?, revoked_by=? WHERE subject=? AND cap=? AND revoked_at IS NULL').run(nowISO(), by || null, s, c);
  try { D.audit(by || 'النظام', 'cap_revoke', 'caps', s, { cap: c, reason: reason || null, rows: r.changes }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return r.changes;
}

function list(subject) {
  const s = String(subject || '').trim().toLowerCase();
  return D.db.prepare('SELECT * FROM caps WHERE subject=? ORDER BY cap, granted_at DESC').all(s);
}

function effective(u) {
  if (isOwner(u)) return registry().map((x) => x.cap);
  const sub = String(u.username || '').toLowerCase();
  const rows = D.db.prepare('SELECT cap FROM caps WHERE subject=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)').all(sub, nowISO());
  return rows.map((r) => r.cap);
}

// ---- ترحيل لمرة واحدة: التفويضات الموجودة تتسجل صفوف في نفس الجدول ----
function migrateOnce() {
  const flag = 'caps_migrated_v1';
  try { if (D.getSettings()[flag]) return { skipped: true }; } catch (e) {}
  let n = 0;
  try {
    for (const r of D.db.prepare('SELECT username,section,granted_by,granted_at,expires_at,revoked_at FROM admin_grants').all()) {
      if (r.revoked_at) continue;
      D.db.prepare('INSERT INTO caps(subject,cap,granted_by,granted_at,expires_at,note) VALUES(?,?,?,?,?,?)')
        .run(String(r.username).toLowerCase(), 'it:' + r.section, r.granted_by, new Date(r.granted_at).toISOString(), r.expires_at ? new Date(r.expires_at).toISOString() : null, 'مرحّل من admin_grants');
      n++;
    }
  } catch (e) {}
  try {
    for (const r of D.db.prepare('SELECT username,screen,action,granted_by,granted_at,to_at,revoked_at FROM perm_grant').all()) {
      if (r.revoked_at) continue;
      const acts = r.action === '*' ? ACTIONS : [r.action];
      for (const a of acts) {
        D.db.prepare('INSERT INTO caps(subject,cap,granted_by,granted_at,expires_at,note) VALUES(?,?,?,?,?,?)')
          .run(String(r.username).toLowerCase(), `screen:${r.screen}:${a}`, r.granted_by, r.granted_at || nowISO(), r.to_at || null, 'مرحّل من perm_grant');
        n++;
      }
    }
  } catch (e) {}
  try {
    for (const r of D.db.prepare('SELECT username,capability,granted_by,granted_at,revoked_at,active FROM fin_permits').all()) {
      if (r.revoked_at || r.active === 0) continue;
      D.db.prepare('INSERT INTO caps(subject,cap,granted_by,granted_at,expires_at,note) VALUES(?,?,?,?,?,?)')
        .run(String(r.username).toLowerCase(), 'fin:' + r.capability, r.granted_by, r.granted_at || nowISO(), null, 'مرحّل من fin_permits');
      n++;
    }
  } catch (e) {}
  try { D.setSetting(flag, { at: nowISO(), rows: n }); } catch (e) {}
  return { migrated: n };
}

// UJ-ORG-8 (قرار محمد ٣٠ ديسمبر ٢٠٢٦): سجل تغييرات الصلاحيات — «مين غيّر صلاحية مين وامتى».
// grant/revoke بيسجلوا cap_grant/cap_revoke في جدول audit من ٢٢ ديسمبر، فالسجل موجود — اللي كان ناقص
// إن راوت caps كله مقفول على المالك، فالأدمن مش قادر يقراه. هنا القراءة بس: الأدمن والمالك.
function changeLog(limit) {
  const n = Math.min(500, Math.max(1, Number(limit) || 200));
  try {
    return D.db.prepare("SELECT id, at, user, action, code, detail FROM audit WHERE entity='caps' AND action IN ('cap_grant','cap_revoke') ORDER BY id DESC LIMIT ?").all(n).map((r) => {
      let d = null; try { d = r.detail ? JSON.parse(r.detail) : null; } catch (e) { d = null; }
      return { id: r.id, at: r.at, by: r.user || '', action: r.action === 'cap_grant' ? 'منح' : 'سحب', subject: r.code || '', cap: (d && d.cap) || null, until: (d && d.until) || null, reason: (d && d.reason) || null, from: (d && d.from) || null, to: (d && d.to) || null };
    });
  } catch (e) { return []; }
}
function activeGrants() {
  try { return D.db.prepare('SELECT subject, cap, granted_by, granted_at, expires_at, note FROM caps WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 500').all(nowISO()); } catch (e) { return []; }
}

// ---- راوت /api/caps: الكتابة للمالك بس · سجل التغييرات قراءة للأدمن والمالك (UJ-ORG-8) ----
function route(ctx) {
  const { req, res, p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'caps') return false;
  const _owner = isOwner(u);
  const _admin = !!u && String(u.role || '') === 'admin';
  // UJ-ORG-8 (قرار محمد ٣٠ ديسمبر ٢٠٢٦): السجل للأدمن والمالك — قراءة فقط، وأي حد تاني 403.
  if (p[1] === 'log' && method === 'GET') {
    if (!(_owner || _admin)) { send(res, 403, { error: 'سجل تغييرات الصلاحيات للأدمن والمالك بس' }); return true; }
    let lim = null; try { lim = ctx.url && ctx.url.searchParams ? ctx.url.searchParams.get('limit') : null; } catch (e) { lim = null; }
    return send(res, 200, { rows: changeLog(lim), active: activeGrants(), view: _admin && !_owner ? 'admin' : 'owner' }), true;
  }
  if (!_owner) { send(res, 403, { error: 'الصلاحيات للمالك وحده' }); return true; }
  if (method === 'GET') {
    const who = p[1] ? decodeURIComponent(String(p[1])) : null;
    if (who) return send(res, 200, { subject: who, grants: list(who), effective: effective({ username: who, role: 'admin' }) }), true;
    return send(res, 200, { registry: registry(), grants: D.db.prepare('SELECT * FROM caps ORDER BY id DESC LIMIT 200').all(), owner: u.username }), true;
  }
  if (method === 'POST') {
    return readBody(req).then((b) => {
      // DEF-347: قرار permguard بيرجع 403 بسبب مكتوب بدل ما يقع في 500
      try {
        if (b.action === 'revoke') { const n = revoke({ subject: b.subject, cap: b.cap, by: u.username, reason: b.reason }); return send(res, 200, { ok: true, revoked: n }); }
        grant({ subject: b.subject, cap: b.cap, by: u.username, until: b.until || null, note: b.note || null });
        return send(res, 200, { ok: true });
      } catch (e) { return send(res, e.status || 400, { error: e.message, code: e.code || null }); }
    }), true;
  }
  send(res, 405, { error: 'الطريقة غير مسموحة' }); return true;
}

module.exports = { can, grant, revoke, list, effective, registry, route, ensure: migrateOnce, isOwner, changeLog, activeGrants, CAPS_TABLE: 'caps' };
