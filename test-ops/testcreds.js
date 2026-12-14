'use strict';
// ============================================================================
// سجل حسابات التيست (بيئة التيست بس)
// مكان واحد فيه بيانات الحسابات التجريبية: اسم المستخدم، كلمة المرور، الدور،
// الحالة، ومين غيّرها وامتى. بيتسجل تلقائيًا مع أي إنشاء حساب أو تغيير كلمة مرور
// أو تعطيل من شاشة المستخدمين، وفيه إضافة/تعديل يدوي من الصفحة.
// على البرود الموديول بيقفل نفسه (isTestEnv=false) والمسارات بترجع 403.
// ============================================================================
const D = require('./db');

const ON = () => { try { return !!D.isTestEnv(); } catch (e) { return false; } };

(function migrate() {
  D.db.exec("CREATE TABLE IF NOT EXISTS test_creds (username TEXT PRIMARY KEY, password TEXT, role TEXT, name TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'active', updated_by TEXT, updated_at INTEGER)");
})();

// تسجيل/تحديث بند. الحقول الفاضية مش بتمسح القيمة القديمة (الاسم والدور بيفضلوا زي ما هما).
function record(o) {
  if (!ON()) return false;
  o = o || {};
  const username = String(o.username || '').trim().toLowerCase();
  if (!username) return false;
  const cur = D.db.prepare('SELECT * FROM test_creds WHERE username=?').get(username) || {};
  const pw = o.password == null ? null : String(o.password);
  D.db.prepare('INSERT INTO test_creds(username,password,role,name,note,status,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(username) DO UPDATE SET password=COALESCE(excluded.password,password), role=COALESCE(excluded.role,role), name=COALESCE(excluded.name,name), note=COALESCE(excluded.note,note), status=excluded.status, updated_by=excluded.updated_by, updated_at=excluded.updated_at')
    .run(username, pw, o.role || cur.role || null, o.name || cur.name || null, o.note || cur.note || null, o.status || 'active', o.by || null, Date.now());
  return true;
}

function list() {
  return D.db.prepare('SELECT * FROM test_creds ORDER BY CASE status WHEN \'active\' THEN 0 ELSE 1 END, username').all()
    .map((r) => ({ username: r.username, password: r.password, role: r.role, name: r.name, note: r.note, status: r.status, updated_by: r.updated_by, updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : null }));
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, bad, nf } = ctx;
  if (!p || p[0] !== 'test-creds') return false;
  if (!ON()) throw forbid('سجل حسابات التيست موجود على بيئة التيست بس');
  if (!u || u.role !== 'admin') throw forbid('سجل حسابات التيست لمدير النظام فقط');
  if (method === 'GET') {
    const users = D.db.prepare("SELECT username,role,active,totp_enabled FROM users WHERE role NOT IN ('portal','driver','applicant','agent') ORDER BY username").all();
    return send(res, 200, { rows: list(), users }), true;
  }
  if (method === 'POST') {
    const b = await readBody(req);
    const un = String(b.username || '').trim().toLowerCase();
    if (!/^[a-z0-9._@-]{3,40}$/.test(un)) throw bad('اسم المستخدم غير صحيح');
    if (!record({ username: un, password: b.password, role: b.role || null, name: b.name || null, note: String(b.note || '').slice(0, 200) || null, status: b.status === 'disabled' ? 'disabled' : 'active', by: u.username })) throw bad('مش قادر أسجل البند');
    D.audit(u.username, 'test_creds_set', 'test_creds', un, { has_password: !!b.password, status: b.status || 'active' });
    return send(res, 200, { ok: true, rows: list() }), true;
  }
  if (method === 'DELETE' && p[1]) {
    const un = decodeURIComponent(String(p[1] || '')).trim().toLowerCase();
    D.db.prepare('DELETE FROM test_creds WHERE username=?').run(un);
    D.audit(u.username, 'test_creds_delete', 'test_creds', un);
    return send(res, 200, { ok: true, rows: list() }), true;
  }
  throw nf();
}

module.exports = { record, list, route, ON };
