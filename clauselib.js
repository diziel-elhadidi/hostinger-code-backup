'use strict';
// CLAUSE-LIBRARY — مكتبة بنود العقد: بنود جاهزة تتضاف للعقد، مقفولة بعد السناب شوت، وليها نسخ.
//
// المشكلة: بنود العقد كانت مدفونة جوّه `contract_templates.terms_json` — مفيش بنك بنود تعيد
// استخدامه، ومفيش نسخ (version): تعديل بند في قالب مش بيسيب أثر، ومش عارف تعرف البند اللي
// في عقد اتعمل امتى اتغيّر ولا لأ.
//
// الحل: جدول `clause_lib` (بند بمفتاح ثابت + نص + رقم نسخة) وجدول `clause_lib_hist`
// (كل نسخة سابقة بكامل نصها ومين عدّلها وامتى). البند بيتضاف للعقد من المكتبة ويدخل
// `client_contracts.clause_votes` بحالة `pending` عشان يمشي في نفس مسار مراجعة البنود.
// **القفل:** بعد توقيع العقد (السناب شوت) الإضافة بتترفض 409 — نفس `contractsign.assertEditable`.
const D = require('./db');

const ROLES = ['admin', 'executive', 'ops_mgr'];     // تعديل المكتبة
const ADD_ROLES = ['admin', 'executive', 'ops_mgr', 'operations'];  // إضافة بند لعقد

function clip(v, n) { const s = String(v == null ? '' : v).trim(); return n && s.length > n ? s.slice(0, n) : s; }
function bad(msg) { const e = new Error(msg); e.status = 400; return e; }
function forbid(msg) { const e = new Error(msg); e.status = 403; return e; }
function nf(msg) { const e = new Error(msg); e.status = 404; return e; }

// هل مسموح نعمل DDL/زرع هنا؟ **على برود لأ** — الجداول بتتعمل بصف نشر (DDL في docs/next.md)،
// والـ٢٦ بند بيانات مش كود فبتتزرع بموافقة صريحة (`settings.clause_lib_seed = '1'`) أو في الدريل/التيست بس.
// السبب: زرع تلقائي عند أول قراءة = أول واحد يفتح الشاشة بيحط ٢٦ صف في قاعدة الإنتاج.
function seedAllowed() {
  if (process.env.NODE_ENV === 'test') return true;              // التيست بس
  try { if (require('./envguard').drillActive()) return true; } catch (e) { }
  try { const st = D.getSettings() || {}; return String(st.clause_lib_seed == null ? '' : st.clause_lib_seed) === '1'; } catch (e) { return false; }
}

function tableReady() {
  try { D.db.prepare('SELECT 1 FROM clause_lib LIMIT 1').get(); return true; } catch (e) { return false; }
}

function ensure(opts) {
  const force = opts && opts.force;
  if (!force && !seedAllowed()) return false;
  D.db.exec("CREATE TABLE IF NOT EXISTS clause_lib (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, title TEXT NOT NULL, body TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT)");
  D.db.exec("CREATE TABLE IF NOT EXISTS clause_lib_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, clause_key TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, by TEXT, at TEXT)");
  D.db.exec('CREATE INDEX IF NOT EXISTS clause_lib_hist_k ON clause_lib_hist(clause_key, version)');
  // البذرة: بنود القالب الافتراضي (٢٦ بند) بمفاتيحها الثابتة — المكتبة تبدأ مليانة مش فاضية
  try {
    const n = D.db.prepare('SELECT COUNT(*) n FROM clause_lib').get().n;
    if (!n) {
      const terms = (require('./ctrtpl').DEFAULT_TERMS || []).filter((t) => t && t.id && t.title && t.text);
      const ins = D.db.prepare('INSERT OR IGNORE INTO clause_lib (key,title,body,active,version,created_by,created_at,updated_by,updated_at) VALUES (?,?,?,1,1,?,?,?,?)');
      for (const t of terms) ins.run(clip(t.id, 40), clip(t.title, 160), clip(t.text, 2000), 'system', D.now(), 'system', D.now());
    }
  } catch (e) { }
  return true;
}
try { ensure(); } catch (e) { }

function rowOut(r) {
  return { key: r.key, title: r.title, body: r.body, active: !!r.active, version: r.version, created_by: r.created_by, created_at: r.created_at, updated_by: r.updated_by, updated_at: r.updated_at };
}

function rows(opts) {
  const all = opts && opts.all;
  const q = all ? 'SELECT * FROM clause_lib ORDER BY key' : 'SELECT * FROM clause_lib WHERE active=1 ORDER BY key';
  try {
    const out = D.db.prepare(q).all().map(rowOut);
    if (out.length) return out;
    if (seedAllowed()) { ensure({ force: true }); return D.db.prepare(q).all().map(rowOut); }
    return out;
  } catch (e) {
    if (!tableReady()) { const er = new Error('مكتبة البنود محتاجة صف نشر: جداول clause_lib/clause_lib_hist لسه مش متعملة على القاعدة دي.'); er.status = 503; er.code = 'CLAUSE_LIB_NOT_MIGRATED'; throw er; }
    return [];
  }
}

function get(key) { try { const r = D.db.prepare('SELECT * FROM clause_lib WHERE key=?').get(clip(key, 40)); return r ? rowOut(r) : null; } catch (e) { return null; } }

function versions(key) {
  try { return D.db.prepare('SELECT version, title, body, by, at FROM clause_lib_hist WHERE clause_key=? ORDER BY version DESC').all(clip(key, 40)); } catch (e) { return []; }
}

// حفظ نسخة قبل أي تعديل — عشان «وليها نسخ» تبقى حقيقية مش وعد
function snapshotVersion(r, by) {
  D.db.prepare('INSERT INTO clause_lib_hist (clause_key,version,title,body,by,at) VALUES (?,?,?,?,?,?)')
    .run(r.key, r.version, r.title, r.body, by || null, D.now());
}

function save(u, b) {
  const title = clip(b.title, 160), body = clip(b.body, 2000);
  if (!title) throw bad('عنوان البند مطلوب');
  if (body.length < 10) throw bad('نص البند مطلوب (١٠ حروف على الأقل)');
  const key = clip(b.key, 40) || ('c' + Date.now().toString(36));
  const cur = get(key);
  if (!cur) {
    const active = b.active === 0 || b.active === false ? 0 : 1;
    D.db.prepare('INSERT INTO clause_lib (key,title,body,active,version,created_by,created_at,updated_by,updated_at) VALUES (?,?,?,?,1,?,?,?,?)')
      .run(key, title, body, active, u.username, D.now(), u.username, D.now());
    try { D.audit(u.username, 'clause_lib_create', 'clause_lib', key, { title, version: 1 }); } catch (e) { }
    return { ok: true, key, version: 1, created: true };
  }
  snapshotVersion(cur, u.username);                    // النسخة القديمة بتتحفظ قبل التغيير
  const active = b.active === 0 || b.active === false ? 0 : 1;
  const v = cur.version + 1;
  D.db.prepare('UPDATE clause_lib SET title=?, body=?, active=?, version=?, updated_by=?, updated_at=? WHERE key=?')
    .run(title, body, active, v, u.username, D.now(), key);
  try { D.audit(u.username, 'clause_lib_update', 'clause_lib', key, { title, from: cur.version, to: v }); } catch (e) { }
  return { ok: true, key, version: v, created: false };
}

// إضافة بند من المكتبة لعقد — مرفوضة بعد السناب شوت (التوقيع)
function addToContract(u, contractId, key) {
  const c = D.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(Math.trunc(+contractId));
  if (!c) throw nf('العقد غير موجود');
  let signed = false;
  try { signed = !!require('./contractsign').isSigned(c.id); } catch (e) { signed = false; }
  if (signed) { const e = new Error('العقد اتوقّع (سناب شوت مقفول) — مفيش إضافة بنود بعد التوقيع. أي تغيير بعقد/ملحق جديد.'); e.status = 409; e.code = 'SIGNED_LOCKED'; throw e; }
  const cl = get(key);
  if (!cl || !cl.active) throw nf('البند مش موجود في المكتبة أو موقوف');
  let votes = [];
  try { votes = JSON.parse(c.clause_votes || '[]') || []; } catch (e) { votes = []; }
  if (votes.some((x) => String(x.id) === cl.key)) throw bad('البند موجود في العقد بالفعل');
  votes.push({ id: cl.key, title: cl.title, text: cl.body, version: cl.version, status: 'pending', from: 'library', added_by: u.username, added_at: D.now() });
  D.db.prepare('UPDATE client_contracts SET clause_votes=?, clause_at=? WHERE id=?').run(JSON.stringify(votes), D.now(), c.id);
  try { D.audit(u.username, 'contract_clause_add', 'client_contracts', String(c.id), { clause: cl.key, version: cl.version }); } catch (e) { }
  return { ok: true, clause: cl.key, version: cl.version, count: votes.length };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (p[0] === 'clause-lib' && !p[1]) {
    if (!u) throw forbid('لازم تسجيل دخول');
    if (method === 'GET') return send(ctx.res, 200, { rows: rows({ all: true }), can_edit: ROLES.includes(String(u.role)), counts: { total: rows({ all: true }).length, active: rows().length } }), true;
    if (method === 'POST') {
      if (!ROLES.includes(String(u.role))) throw forbid('تعديل مكتبة البنود للإدارة والعمليات بس');
      const b = await readBody(ctx.req);
      const r = save(u, b);
      return send(ctx.res, 200, Object.assign({ rows: rows({ all: true }) }, r)), true;
    }
  }
  if (p[0] === 'clause-lib' && p[1] && p[2] === 'history' && method === 'GET') {
    if (!u) throw forbid('لازم تسجيل دخول');
    return send(ctx.res, 200, { key: clip(p[1], 40), versions: versions(p[1]) }), true;
  }
  if (p[0] === 'client-contracts' && p[1] && p[2] === 'clauses' && method === 'POST') {
    if (!u || !ADD_ROLES.includes(String(u.role))) throw forbid('إضافة بند للعقد للعمليات والإدارة بس');
    const b = await readBody(ctx.req);
    return send(ctx.res, 200, addToContract(u, p[1], b.clause_key || b.key)), true;
  }
  return false;
}

module.exports = { ensure, rows, get, versions, save, addToContract, route, seedAllowed, tableReady, ROLES, ADD_ROLES };
