'use strict';
// ============================================================================
// offboard.js — بند UJ-HR-2.2 «سحب الصلاحية عند ترك العمل»
//   إجراء خروج موحّد بدل «تعطيل الحساب وخلاص»:
//     ١) معاينة: الجلسات المفتوحة · المهام المفتوحة · العهد/العهود المفتوحة · الصلاحيات.
//     ٢) تنفيذ: تعطيل الحساب + مسح كل الجلسات + تحويل المهام المفتوحة لمسؤول بديل
//        (إجباري لو فيه مهام) + تسجيل سطر خروج بعدّادات لحظة التنفيذ.
//   القاعدة: مفيش تعطيل لمستخدم عليه شغل مفتوح من غير تحويل — ومفيش تنفيذ من غير سبب مكتوب.
//
//   GET  /api/offboard/preview?user=     معاينة (أدمن/HR بس)
//   POST /api/offboard {user, transfer_to, reason}
//   GET  /api/offboard/log?user=         سجل الخروج
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit };
  try { ensure(); } catch (e) { console.error('offboard.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS offboard_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, user_id INTEGER, transfer_to TEXT,
    reason TEXT, sessions_closed INTEGER, tasks_moved INTEGER, permissions TEXT,
    by TEXT, at TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_offboard_user ON offboard_log(username, id)');
}
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
// حالات المهام المقفولة — الباقي «شغل مفتوح»
const TASK_CLOSED = ['مكتملة', 'منفذ', 'ملغاة', 'مغلقة', 'مقفولة'];

function _user(username) {
  const x = DB();
  const u = x.db.prepare('SELECT id,username,name,role,active,perms,party FROM users WHERE username=?').get(String(username || '').trim());
  if (!u) { const e = new Error('المستخدم غير موجود: ' + (username || '')); e.status = 404; throw e; }
  return u;
}
function _openTasks(x, username) {
  const ph = TASK_CLOSED.map(() => '?').join(',');
  return x.db.prepare(`SELECT code,title,status FROM tasks WHERE assignee=? AND COALESCE(status,'') NOT IN (${ph})`).all(String(username), ...TASK_CLOSED);
}
function _openCustody(x, username) {
  // عهود مفتوحة = سجلات عهدة مالهاش رد (custody.returned_at فاضي) ومسجّلة على المستخدم
  try { return x.db.prepare("SELECT COUNT(*) c FROM custody WHERE by_user=? AND (returned_at IS NULL OR returned_at='')").get(String(username)).c || 0; } catch (e) { return 0; }
}
function preview(username) {
  const x = DB(); ensure();
  const u = _user(username);
  const sessions = (() => { try { return x.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=?').get(u.id).c || 0; } catch (e) { return 0; } })();
  const tasks = _openTasks(x, u.username);
  const custody = _openCustody(x, u.username);
  return {
    user: { username: u.username, name: u.name, role: u.role, active: Number(u.active) === 1, party: u.party || null },
    sessions, open_tasks: tasks.length, tasks,
    open_custody: custody,
    perms: u.perms || '',
    blockers: [].concat(tasks.length ? ['فيه ' + tasks.length + ' مهمة مفتوحة — لازم تتحوّل لمسؤول بديل'] : [], custody ? ['فيه ' + custody + ' عهدة مفتوحة — لازم تتقفل أو تتحوّل'] : [])
  };
}

function execute(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const pv = preview(input.user || input.username);
  const reason = String(input.reason || '').trim();
  if (!reason) { const e = new Error('سبب الخروج مكتوب إجباري (استقالة · إنهاء · نقل قسم)'); e.status = 400; throw e; }
  const transferTo = String(input.transfer_to || input.transferTo || '').trim();
  if (pv.open_tasks > 0 && !transferTo) { const e = new Error('فيه ' + pv.open_tasks + ' مهمة مفتوحة — حدد المسؤول البديل (transfer_to) قبل تعطيل الحساب'); e.status = 400; throw e; }
  if (transferTo) {
    const t = x.db.prepare('SELECT username,active FROM users WHERE username=?').get(transferTo);
    if (!t) { const e = new Error('المسؤول البديل غير موجود: ' + transferTo); e.status = 404; throw e; }
    if (Number(t.active) !== 1) { const e = new Error('المسؤول البديل حسابه موقوف: ' + transferTo); e.status = 400; throw e; }
    if (String(t.username) === String(pv.user.username)) { const e = new Error('مينفعش تحوّل مهام المستخدم لنفسه'); e.status = 400; throw e; }
  }
  const at = nowIso(x);
  const out = x.db.prepare('BEGIN').run ? null : null;
  x.db.exec('BEGIN');
  try {
    let moved = 0;
    if (transferTo && pv.open_tasks > 0) {
      const ph = TASK_CLOSED.map(() => '?').join(',');
      moved = x.db.prepare(`UPDATE tasks SET assignee=?, updated_at=? WHERE assignee=? AND COALESCE(status,'') NOT IN (${ph})`).run(transferTo, at, pv.user.username, ...TASK_CLOSED).changes;
    }
    x.db.prepare('UPDATE users SET active=0, updated_at=? WHERE id=?').run(at, pv.user.username ? x.db.prepare('SELECT id FROM users WHERE username=?').get(pv.user.username).id : 0);
    let closed = 0;
    try { closed = x.db.prepare('DELETE FROM sessions WHERE user_id=?').run(x.db.prepare('SELECT id FROM users WHERE username=?').get(pv.user.username).id).changes; } catch (e) { closed = 0; }
    x.db.prepare('INSERT INTO offboard_log(username,user_id,transfer_to,reason,sessions_closed,tasks_moved,permissions,by,at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(pv.user.username, x.db.prepare('SELECT id FROM users WHERE username=?').get(pv.user.username).id, transferTo || null, reason, closed, moved, pv.perms || '', WHO(user), at);
    x.db.exec('COMMIT');
    try { x.audit(WHO(user), 'offboard', 'users', pv.user.username, { reason, transfer_to: transferTo || null, sessions: closed, tasks: moved }); } catch (e) { }
    return { ok: true, user: pv.user.username, sessions_closed: closed, tasks_moved: moved, transfer_to: transferTo || null, at };
  } catch (e) {
    try { x.db.exec('ROLLBACK'); } catch (x2) { }
    throw e;
  }
}

function log(username) {
  const x = DB(); ensure();
  let sql = 'SELECT * FROM offboard_log'; const a = [];
  if (username) { sql += ' WHERE username=?'; a.push(String(username)); }
  sql += ' ORDER BY id DESC LIMIT 200';
  return { count: 0, rows: x.db.prepare(sql).all(...a) };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'offboard') return false;
  const role = String((u && u.role) || '');
  const ALLOWED = ['admin', 'executive', 'hr', 'hr_mgr', 'it', 'it_officer'];
  if (!ALLOWED.includes(role)) throw forbid('إجراء الخروج للإدارة والموارد البشرية والـIT بس');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && p[1] === 'preview') return send(res, 200, preview(url.searchParams.get('user'))), true;
  if (method === 'GET' && p[1] === 'log') { const r = log(url.searchParams.get('user')); r.count = r.rows.length; return send(res, 200, r), true; }
  if (method === 'POST' && !p[1]) { const b = await readBody(req); return send(res, 200, execute(b, u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, preview, execute, log, TASK_CLOSED };
