'use strict';
/* ==========================================================================
   ownerroom.js — ثلاث شاشات خاصة بالمالك جوه تطبيق الستاف:
     1) «غرفتي»: مساحة خاصة (رفع/تحميل/مجلدات/وسوم/ملاحظات/بحث) للمالك فقط.
        ممنوع أي موظف حتى الأدمن يشوف المحتوى أو قائمة الملفات — الرد 403.
     2) «مهام الفريق»: كل مهام الأدوار في مكان واحد (مين شغال على إيه، الحالة،
        المتأخر، آخر تحديث) + المالك يعلّق أو يطلب تحديث من صاحب المهمة.
     3) «الوكيل»: صفحة مساعد المالك جوه النظام — الشغل الجاري، آخر ما خلص،
        اللي مستني قرار المالك، وإرسال ملف أو طلب. البيانات من جداول حقيقية
        (dz_requests + tasks + audit) مش نص ثابت.

   API:
     GET    /api/room                      → { folders, files, notes, grants, log, tags, stats, access }
     POST   /api/room/files                { name, data(base64), folder?, tags?, note? }
     GET    /api/room/file/:id[?dl=1]      → الملف نفسه (تحميل/عرض)
     PUT    /api/room/file/:id             { name?, tags?, note?, folder? }
     DELETE /api/room/file/:id
     POST   /api/room/folders              { name, parent? }
     PUT    /api/room/folders/:id          { name? , parent? }
     DELETE /api/room/folders/:id
     POST   /api/room/notes                { title?, body, tags? }
     PUT    /api/room/notes/:id            { title?, body?, tags? }
     DELETE /api/room/notes/:id
     POST   /api/room/grant                { username }
     DELETE /api/room/grant/:username
     GET    /api/team                      → { tasks, people, counts }
     POST   /api/team/:code/comment        { body }
     POST   /api/team/:code/ask            { note? }
     GET    /api/instinct                  → { working, waiting, new, done, counts, activity, files }
     POST   /api/instinct/request          { title, details?, file?:{name,data} }
     GET    /api/instinct/file/:id
   كل عمليات الوصول بتتكتب في room_log وفي جدول audit العام.
   ========================================================================== */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const D = require('./db');

const ROOM_DIR = path.join(D.DATA_DIR, 'room');
const MAX_FILE = 12 * 1024 * 1024;   // ١٢ ميجا للملف الواحد

const MIME = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip', '.rar': 'application/vnd.rar', '.7z': 'application/x-7z-compressed',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav',
  '.heic': 'image/heic', '.apk': 'application/vnd.android.package-archive', '.dwg': 'application/acad', '.dxf': 'image/vnd.dxf'
};
const INLINE = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.txt', '.csv', '.md']);
/* أنواع تنفيذية أو بتتنفذ في المتصفح: ممنوعة نهائيًا كملفات مرفوعة */
const BANNED = new Set(['.php', '.php3', '.php4', '.php5', '.phtml', '.phar', '.cgi', '.pl', '.py', '.sh', '.bash', '.js', '.mjs', '.cjs', '.html', '.htm', '.shtml', '.xhtml', '.svg', '.xml', '.htaccess', '.htpasswd', '.exe', '.bat', '.cmd', '.com', '.scr', '.msi', '.jar', '.vbs', '.ps1']);

function ensure() {
  D.db.exec(`
    CREATE TABLE IF NOT EXISTS room_folders(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, parent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, created_by TEXT);
    CREATE TABLE IF NOT EXISTS room_files(
      id INTEGER PRIMARY KEY AUTOINCREMENT, folder INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL,
      mime TEXT, size INTEGER NOT NULL DEFAULT 0, stored TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by TEXT);
    CREATE INDEX IF NOT EXISTS room_files_folder ON room_files(folder);
    CREATE TABLE IF NOT EXISTS room_notes(
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT);
    CREATE TABLE IF NOT EXISTS room_grants(
      username TEXT PRIMARY KEY, user_id INTEGER, granted_by TEXT, at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS room_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', ip TEXT);
    CREATE INDEX IF NOT EXISTS room_log_at ON room_log(at DESC);
    CREATE TABLE IF NOT EXISTS instinct_files(
      id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER, name TEXT NOT NULL, mime TEXT,
      size INTEGER NOT NULL DEFAULT 0, stored TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT);
  `);
  fs.mkdirSync(ROOM_DIR, { recursive: true });
}
ensure();

/* ---------- الصلاحية: المالك فقط + أي حد يمنحه المالك صراحة ---------- */
function isOwner(u) { try { return !!u && require('./backupx').isOwner(u); } catch (e) { return false; } }
function uname(u) { return String((u && u.username) || '').toLowerCase(); }
function access(u) {
  const owner = isOwner(u);
  let g = null;
  try { g = u ? D.db.prepare('SELECT * FROM room_grants WHERE username=?').get(uname(u)) : null; } catch (e) { g = null; }
  return { owner: owner, granted: !!g, ok: owner || !!g };
}

function ipOf() { try { const st = D.reqCtx && D.reqCtx.getStore && D.reqCtx.getStore(); return (st && st.ip) || null; } catch (e) { return null; } }
/* كل وصول بيتسجل مرتين: سجل الغرفة (للعرض جوه الصفحة) وسجل التدقيق العام (audit) */
function log(u, action, target, detail) {
  const who = String((u && u.username) || '-');
  try { D.db.prepare('INSERT INTO room_log(at,actor,action,target,detail,ip) VALUES(?,?,?,?,?,?)').run(D.now(), who, String(action), String(target || '').slice(0, 200), String(detail || '').slice(0, 300), ipOf()); } catch (e) { /* السجل ما يوقفش العملية */ }
  try { D.audit(who, action, 'room', String(target || '').slice(0, 200), detail ? { note: String(detail).slice(0, 300) } : undefined); } catch (e) { }
}

const clean = (s, n) => String(s == null ? '' : s).trim().slice(0, n || 200);
const cleanName = (s) => path.basename(String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).slice(0, 150);
const cleanTags = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10).join(',');

function cairoToday() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); }
}
function dayOf(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; }

/* =============================== الراوتر =============================== */
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  const k = p[0];
  if (k !== 'room' && k !== 'team' && k !== 'instinct') return false;
  if (!u) throw forbid('سجّل الدخول الأول');

  const A = access(u);
  if (!A.ok) {
    /* محاولة وصول مرفوضة: تتسجل بالكامل قبل الرفض — إثبات إن حد جرّب يدخل */
    log(u, 'room_denied', p.slice(1).join('/'), 'محاولة وصول من حساب من غير تصريح (الدور: ' + String(u.role || '') + ')');
    throw forbid('هذه المساحة للمالك فقط. ولا تصريح لحسابك.');
  }

  /* ------------------------------ غرفتي ------------------------------ */
  if (k === 'room') {
    if (method === 'GET' && !p[1]) {
      const q = clean(url.searchParams.get('q'), 80);
      const tag = clean(url.searchParams.get('tag'), 40);
      const folderRaw = url.searchParams.get('folder');
      const folder = folderRaw == null || folderRaw === '' ? null : (parseInt(folderRaw, 10) || 0);
      const folders = D.db.prepare('SELECT id,name,parent,created_at FROM room_folders ORDER BY name').all();
      const counts = {}; for (const r of D.db.prepare('SELECT folder, count(*) n FROM room_files GROUP BY folder').all()) counts[r.folder] = r.n;
      let sql = 'SELECT id,folder,name,mime,size,tags,note,created_at,created_by FROM room_files WHERE 1=1'; const args = [];
      if (q) { sql += ' AND (name LIKE ? OR note LIKE ? OR tags LIKE ?)'; args.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); }
      if (tag) { sql += " AND (','||replace(tags,' ','')||',') LIKE ?"; args.push('%,' + tag.replace(/\s+/g, '') + ',%'); }
      if (folder !== null && folder > 0 && !q && !tag) { sql += ' AND folder=?'; args.push(folder); }   /* folder=0 = كل الملفات (بما فيها اللي جوه مجلدات) */
      sql += ' ORDER BY id DESC LIMIT 400';
      const files = D.db.prepare(sql).all(...args);
      const notes = D.db.prepare('SELECT id,title,body,tags,created_at,updated_at FROM room_notes ORDER BY id DESC LIMIT 200').all();
      const grants = D.db.prepare('SELECT username,at,granted_by FROM room_grants ORDER BY at DESC').all();
      const logRows = D.db.prepare("SELECT at,actor,action,target,detail FROM room_log WHERE action LIKE 'room_%' ORDER BY id DESC LIMIT 80").all();
      const stats = D.db.prepare('SELECT count(*) n, coalesce(sum(size),0) b FROM room_files').get();
      const tagSet = [];
      for (const r of D.db.prepare('SELECT tags FROM room_files').all()) for (const t of String(r.tags || '').split(',')) { const x = t.trim(); if (x && tagSet.indexOf(x) < 0) tagSet.push(x); }
      log(u, 'room_open', q ? 'بحث' : 'غرفتي', q ? ('بحث: ' + q) : 'فتح الصفحة');
      return send(res, 200, {
        ok: true, access: { owner: A.owner, granted: A.granted }, folder: folder === null ? 0 : folder,
        folders: folders.map((f) => Object.assign({}, f, { n: counts[f.id] || 0 })), files: files, notes: notes,
        grants: grants, log: logRows, tags: tagSet.sort(), stats: { files: stats.n, bytes: stats.b }
      }), true;
    }

    if (method === 'POST' && p[1] === 'files') {
      const b = (await readBody(req, 20e6)) || {};
      const name = cleanName(b.name);
      if (!name) throw bad('اسم الملف مطلوب');
      const ext = path.extname(name).toLowerCase();
      if (BANNED.has(ext)) throw bad('هذا النوع من الملفات ممنوع في المساحة الخاصة');
      const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64');
      if (!buf.length) throw bad('الملف فاضي');
      if (buf.length > MAX_FILE) throw bad('الحد الأقصى للملف ١٢ ميجا');
      const folder = parseInt(b.folder, 10) || 0;
      if (folder) { const f = D.db.prepare('SELECT id FROM room_folders WHERE id=?').get(folder); if (!f) throw bad('المجلد غير موجود'); }
      const stored = crypto.randomBytes(16).toString('hex') + ext;
      fs.mkdirSync(ROOM_DIR, { recursive: true });
      fs.writeFileSync(path.join(ROOM_DIR, stored), buf, { mode: 0o600 });
      const id = D.db.prepare('INSERT INTO room_files(folder,name,mime,size,stored,tags,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(folder, name, MIME[ext] || 'application/octet-stream', buf.length, stored, cleanTags(b.tags), clean(b.note, 500), D.now(), u.username).lastInsertRowid;
      log(u, 'room_upload', name, buf.length + ' بايت');
      return send(res, 200, { ok: true, id: Number(id), name: name, size: buf.length }), true;
    }

    if (method === 'GET' && p[1] === 'file' && p[2]) {
      const r = D.db.prepare('SELECT * FROM room_files WHERE id=?').get(parseInt(p[2], 10));
      if (!r) throw nf('الملف غير موجود');
      const full = path.join(ROOM_DIR, path.basename(r.stored));
      if (!fs.existsSync(full)) throw nf('الملف غير موجود على السيرفر');
      log(u, 'room_download', r.name, url.searchParams.get('dl') === '1' ? 'تحميل' : 'عرض');
      const ext = path.extname(r.name).toLowerCase();
      const inline = INLINE.has(ext) && url.searchParams.get('dl') !== '1';
      res.writeHead(200, {
        'Content-Type': r.mime || 'application/octet-stream', 'Content-Length': fs.statSync(full).size,
        'Content-Disposition': (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(r.name),
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'"
      });
      fs.createReadStream(full).pipe(res);
      return true;
    }

    if ((method === 'PUT' || method === 'PATCH') && p[1] === 'file' && p[2]) {
      const r = D.db.prepare('SELECT * FROM room_files WHERE id=?').get(parseInt(p[2], 10));
      if (!r) throw nf('الملف غير موجود');
      const b = (await readBody(req)) || {};
      const sets = []; const args = [];
      if (b.name !== undefined) { const n = cleanName(b.name); if (!n) throw bad('اسم الملف مطلوب'); sets.push('name=?'); args.push(n); }
      if (b.tags !== undefined) { sets.push('tags=?'); args.push(cleanTags(b.tags)); }
      if (b.note !== undefined) { sets.push('note=?'); args.push(clean(b.note, 500)); }
      if (b.folder !== undefined) { const f = parseInt(b.folder, 10) || 0; if (f) { if (!D.db.prepare('SELECT id FROM room_folders WHERE id=?').get(f)) throw bad('المجلد غير موجود'); } sets.push('folder=?'); args.push(f); }
      if (!sets.length) return send(res, 200, { ok: true }), true;
      D.db.prepare('UPDATE room_files SET ' + sets.join(',') + ' WHERE id=?').run(...args, r.id);
      log(u, 'room_edit', r.name, 'تعديل بيانات الملف');
      return send(res, 200, { ok: true }), true;
    }

    if (method === 'DELETE' && p[1] === 'file' && p[2]) {
      const r = D.db.prepare('SELECT * FROM room_files WHERE id=?').get(parseInt(p[2], 10));
      if (!r) throw nf('الملف غير موجود');
      try { require('./actionlog').purgeFileSafe(path.join(ROOM_DIR, path.basename(r.stored)), 'حذف مرفق غرفة المالك', { by: 'system', role: 'system' }); } catch (e) { }
      D.db.prepare('DELETE FROM room_files WHERE id=?').run(r.id);
      log(u, 'room_delete_file', r.name, 'حذف ملف');
      return send(res, 200, { ok: true }), true;
    }

    if (method === 'POST' && p[1] === 'folders') {
      const b = (await readBody(req)) || {};
      const name = clean(b.name, 80);
      if (!name) throw bad('اسم المجلد مطلوب');
      const parent = parseInt(b.parent, 10) || 0;
      const id = D.db.prepare('INSERT INTO room_folders(name,parent,created_at,created_by) VALUES(?,?,?,?)').run(name, parent, D.now(), u.username).lastInsertRowid;
      log(u, 'room_folder_new', name, 'مجلد جديد');
      return send(res, 200, { ok: true, id: Number(id) }), true;
    }

    if ((method === 'PUT' || method === 'PATCH') && p[1] === 'folders' && p[2]) {
      const f = D.db.prepare('SELECT * FROM room_folders WHERE id=?').get(parseInt(p[2], 10));
      if (!f) throw nf('المجلد غير موجود');
      const b = (await readBody(req)) || {};
      const name = b.name !== undefined ? clean(b.name, 80) : f.name;
      if (!name) throw bad('اسم المجلد مطلوب');
      D.db.prepare('UPDATE room_folders SET name=? WHERE id=?').run(name, f.id);
      log(u, 'room_folder_edit', name, 'تعديل مجلد');
      return send(res, 200, { ok: true }), true;
    }

    if (method === 'DELETE' && p[1] === 'folders' && p[2]) {
      const f = D.db.prepare('SELECT * FROM room_folders WHERE id=?').get(parseInt(p[2], 10));
      if (!f) throw nf('المجلد غير موجود');
      const n = D.db.prepare('SELECT count(*) n FROM room_files WHERE folder=?').get(f.id).n;
      if (n) throw bad('المجلد يحتوي على ' + n + ' ملف. انقلهم أو امسحهم الأول');
      D.db.prepare('DELETE FROM room_folders WHERE id=?').run(f.id);
      log(u, 'room_folder_delete', f.name, 'حذف مجلد');
      return send(res, 200, { ok: true }), true;
    }

    if (method === 'POST' && p[1] === 'notes') {
      const b = (await readBody(req)) || {};
      const body = clean(b.body, 20000);
      if (!body) throw bad('نص الملاحظة مطلوب');
      const id = D.db.prepare('INSERT INTO room_notes(title,body,tags,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?)')
        .run(clean(b.title, 200), body, cleanTags(b.tags), D.now(), D.now(), u.username).lastInsertRowid;
      log(u, 'room_note_new', clean(b.title, 60) || 'ملاحظة', 'ملاحظة جديدة');
      return send(res, 200, { ok: true, id: Number(id) }), true;
    }

    if ((method === 'PUT' || method === 'PATCH') && p[1] === 'notes' && p[2]) {
      const n = D.db.prepare('SELECT * FROM room_notes WHERE id=?').get(parseInt(p[2], 10));
      if (!n) throw nf('الملاحظة غير موجودة');
      const b = (await readBody(req)) || {};
      const title = b.title !== undefined ? clean(b.title, 200) : n.title;
      const body = b.body !== undefined ? clean(b.body, 20000) : n.body;
      if (!body) throw bad('نص الملاحظة مطلوب');
      const tags = b.tags !== undefined ? cleanTags(b.tags) : n.tags;
      D.db.prepare('UPDATE room_notes SET title=?,body=?,tags=?,updated_at=? WHERE id=?').run(title, body, tags, D.now(), n.id);
      log(u, 'room_note_edit', title || 'ملاحظة', 'تعديل ملاحظة');
      return send(res, 200, { ok: true }), true;
    }

    if (method === 'DELETE' && p[1] === 'notes' && p[2]) {
      const n = D.db.prepare('SELECT * FROM room_notes WHERE id=?').get(parseInt(p[2], 10));
      if (!n) throw nf('الملاحظة غير موجودة');
      D.db.prepare('DELETE FROM room_notes WHERE id=?').run(n.id);
      log(u, 'room_note_delete', n.title || 'ملاحظة', 'حذف ملاحظة');
      return send(res, 200, { ok: true }), true;
    }

    if (method === 'POST' && p[1] === 'grant') {
      if (!A.owner) throw forbid('المنح للمالك فقط');
      const b = (await readBody(req)) || {};
      const target = uname({ username: b.username });
      if (!target) throw bad('اسم المستخدم مطلوب');
      const row = D.db.prepare('SELECT id,username,name,role,active FROM users WHERE lower(username)=?').get(target);
      if (!row) throw nf('لا مستخدم بهذا الاسم');
      if (!row.active) throw bad('هذا الحساب متوقف');
      D.db.prepare('INSERT INTO room_grants(username,user_id,granted_by,at) VALUES(?,?,?,?) ON CONFLICT(username) DO UPDATE SET user_id=excluded.user_id, granted_by=excluded.granted_by, at=excluded.at')
        .run(String(row.username).toLowerCase(), row.id, u.username, D.now());
      log(u, 'room_grant', row.username, 'منح دخول لغرفتي');
      return send(res, 200, { ok: true }), true;
    }

    if (method === 'DELETE' && p[1] === 'grant' && p[2]) {
      if (!A.owner) throw forbid('السحب للمالك فقط');
      const target = uname({ username: decodeURIComponent(p[2]) });
      D.db.prepare('DELETE FROM room_grants WHERE username=?').run(target);
      log(u, 'room_grant_revoke', target, 'سحب دخول غرفتي');
      return send(res, 200, { ok: true }), true;
    }

    throw nf('المسار غير موجود');
  }

  /* --------------------------- مهام الفريق --------------------------- */
  if (k === 'team') {
    if (method === 'GET' && !p[1]) {
      const rows = D.db.prepare(
        "SELECT t.code,t.title,t.assignee,t.due,t.priority,t.status,t.kind,t.scope,t.updated_at,t.created_at,t.details,t.result,t.requested_by," +
        " e.name AS emp_name, e.role AS emp_role," +
        " (SELECT count(*) FROM comments c WHERE c.ref_e='tasks' AND c.ref_code=t.code) AS comments," +
        " (SELECT c.body FROM comments c WHERE c.ref_e='tasks' AND c.ref_code=t.code ORDER BY c.id DESC LIMIT 1) AS last_comment," +
        " (SELECT c.created_at FROM comments c WHERE c.ref_e='tasks' AND c.ref_code=t.code ORDER BY c.id DESC LIMIT 1) AS last_comment_at," +
        " (SELECT a.note FROM activities a WHERE a.ref_e='tasks' AND a.ref_code=t.code AND a.kind='طلب تحديث' ORDER BY a.id DESC LIMIT 1) AS last_ask," +
        " (SELECT a.created_at FROM activities a WHERE a.ref_e='tasks' AND a.ref_code=t.code AND a.kind='طلب تحديث' ORDER BY a.id DESC LIMIT 1) AS last_ask_at" +
        " FROM tasks t LEFT JOIN employees e ON e.code=t.assignee WHERE t.status<>'ملغاة'" +
        " ORDER BY CASE WHEN t.status IN ('قيد التنفيذ','بانتظار الاعتماد') THEN 0 WHEN t.status='جديدة' THEN 1 ELSE 2 END, coalesce(t.updated_at,t.created_at) DESC LIMIT 500").all();
      const today = cairoToday();
      const counts = { total: rows.length, open: 0, working: 0, waiting: 0, done: 0, overdue: 0 };
      const people = {}; const tasks = [];
      for (const r of rows) {
        const due = dayOf(r.due);
        const open = !['مكتملة', 'منفذ'].includes(String(r.status || ''));
        const overdue = !!due && open && due < today;
        const t = Object.assign({}, r, { due: due || null, overdue: overdue, due_today: !!due && due === today, open: open });
        tasks.push(t);
        if (open) counts.open++;
        if (String(r.status) === 'قيد التنفيذ') counts.working++;
        if (String(r.status) === 'بانتظار الاعتماد') counts.waiting++;
        if (String(r.status) === 'مكتملة' || String(r.status) === 'منفذ') counts.done++;
        if (overdue) counts.overdue++;
        const key = String(r.assignee || 'غير محدد');
        const p0 = people[key] || (people[key] = { key: key, name: r.emp_name || key, role: r.emp_role || '', open: 0, overdue: 0, working: 0, total: 0, last: null });
        p0.total++;
        if (open) p0.open++;
        if (overdue) p0.overdue++;
        if (String(r.status) === 'قيد التنفيذ') p0.working++;
        const stamp = r.updated_at || r.created_at || '';
        if (stamp && (!p0.last || stamp > p0.last)) p0.last = stamp;
      }
      const peopleList = Object.keys(people).map((x) => people[x]).sort((a, b) => (b.open - a.open) || String(a.name).localeCompare(String(b.name)));
      log(u, 'team_open', 'مهام الفريق', 'فتح متابعة مهام الفريق');
      return send(res, 200, { ok: true, tasks: tasks, people: peopleList, counts: counts, today: today }), true;
    }

    if (method === 'POST' && p[1] && p[2] === 'comment') {
      const code = String(p[1]).slice(0, 40);
      const t = D.db.prepare('SELECT code,title,assignee FROM tasks WHERE code=?').get(code);
      if (!t) throw nf('المهمة غير موجودة');
      const b = (await readBody(req)) || {};
      const body = clean(b.body, 2000);
      if (!body) throw bad('نص التعليق مطلوب');
      D.db.prepare('INSERT INTO comments(ref_e,ref_code,body,created_at,created_by_id,created_by) VALUES(?,?,?,?,?,?)').run('tasks', code, body, D.now(), u.id, u.username);
      const target = D.db.prepare("SELECT id FROM users WHERE employee=? AND active=1").get(String(t.assignee || ''));
      if (target && target.id !== u.id) { try { require('./notify').notify([target.id], { title: 'تعليق المالك على مهمتك', body: 'المالك علّق على «' + String(t.title || code).slice(0, 80) + '»: ' + body.slice(0, 160), url: '/staff/#/tasks', tag: 'owner-cmt-' + code , type: 'tasks'}); } catch (e) { } }
      log(u, 'team_comment', code, body.slice(0, 120));
      return send(res, 200, { ok: true }), true;
    }

    if (method === 'POST' && p[1] && p[2] === 'ask') {
      const code = String(p[1]).slice(0, 40);
      const t = D.db.prepare('SELECT code,title,assignee FROM tasks WHERE code=?').get(code);
      if (!t) throw nf('المهمة غير موجودة');
      const b = (await readBody(req)) || {};
      const note = clean(b.note, 500) || 'المالك طلب تحديث على المهمة';
      D.db.prepare('INSERT INTO activities(ref_e,ref_code,kind,note,created_at,created_by_id,created_by) VALUES(?,?,?,?,?,?,?)').run('tasks', code, 'طلب تحديث', note, D.now(), u.id, u.username);
      const target = D.db.prepare("SELECT id FROM users WHERE employee=? AND active=1").get(String(t.assignee || ''));
      if (target && target.id !== u.id) { try { require('./notify').notify([target.id], { title: 'المالك طلب تحديث', body: 'على المهمة «' + String(t.title || code).slice(0, 90) + '»: ' + note.slice(0, 160), url: '/staff/#/tasks', tag: 'owner-ask-' + code , type: 'tasks'}); } catch (e) { } }
      log(u, 'team_ask', code, note.slice(0, 120));
      return send(res, 200, { ok: true }), true;
    }

    throw nf('المسار غير موجود');
  }

  /* ------------------------------ الوكيل ------------------------------ */
  if (k === 'instinct') {
    if (method === 'GET' && !p[1]) {
      const sel = "SELECT id,ref,title,details,status,source,owner_label,created_at,updated_at,done_at,plan_lines FROM dz_requests WHERE status=? ORDER BY coalesce(updated_at,created_at) DESC LIMIT 40";
      const byStatus = (st) => D.db.prepare(sel).all(st);
      const counts = {}; for (const r of D.db.prepare('SELECT status,count(*) n FROM dz_requests GROUP BY status').all()) counts[r.status] = r.n;
      const since = new Date(Date.now() - 14 * 86400000).toISOString();
      const activity = D.db.prepare("SELECT at,user,action,entity,code FROM audit WHERE at>? AND (user IN ('instinct') OR entity='room') ORDER BY id DESC LIMIT 30").all(since);
      const files = D.db.prepare('SELECT id,name,size,created_at FROM instinct_files ORDER BY id DESC LIMIT 20').all();
      log(u, 'instinct_open', 'صفحة الوكيل', 'فتح الصفحة');
      return send(res, 200, { ok: true, working: byStatus('working'), waiting: byStatus('waiting'), fresh: byStatus('new'), done: byStatus('done'), counts: counts, activity: activity, files: files }), true;
    }

    if (method === 'POST' && p[1] === 'request') {
      const b = (await readBody(req, 20e6)) || {};
      const title = clean(b.title, 400);
      if (!title) throw bad('عنوان الطلب مطلوب');
      const details = clean(b.details, 8000);
      const now = D.now();
      const rid = D.tx(() => {
        const r = D.db.prepare("INSERT INTO dz_requests(ref,title,details,source,source_ref,status,owner_label,plan_lines,created_at,updated_at,done_at) VALUES('',?,?,'system','',?,?,?,?,?,NULL)")
          .run(title, details, 'new', 'النظام', '[]', now, now);
        const id = Number(r.lastInsertRowid);
        D.db.prepare("UPDATE dz_requests SET ref='REQ-'||printf('%03d',id) WHERE id=?").run(id);
        D.db.prepare("INSERT INTO dz_request_events(request_id,at,actor,kind,from_status,to_status,note) VALUES(?,?,?,'created',NULL,'new','')").run(id, now, String(u.username || ''));
        return id;
      });
      let fileId = null;
      if (b.file && b.file.data) {
        const name = cleanName(b.file.name);
        const ext = path.extname(name).toLowerCase();
        if (name && !BANNED.has(ext)) {
          const buf = Buffer.from(String(b.file.data).replace(/^data:[^,]*,/, ''), 'base64');
          if (buf.length && buf.length <= MAX_FILE) {
            const stored = crypto.randomBytes(16).toString('hex') + ext;
            fs.mkdirSync(ROOM_DIR, { recursive: true }); fs.writeFileSync(path.join(ROOM_DIR, stored), buf, { mode: 0o600 });
            fileId = Number(D.db.prepare('INSERT INTO instinct_files(request_id,name,mime,size,stored,created_at,created_by) VALUES(?,?,?,?,?,?,?)')
              .run(rid, name, MIME[ext] || 'application/octet-stream', buf.length, stored, now, u.username).lastInsertRowid);
          }
        }
      }
      try { const ids = D.db.prepare("SELECT id FROM users WHERE username IN ('instinct') AND active=1").all().map((r) => r.id); if (ids.length) require('./notify').notify(ids, { title: 'طلب جديد من المالك', body: title.slice(0, 120), url: '/staff/#/instinct', tag: 'owner-req-' + rid , type: 'offers'}); } catch (e) { }
      log(u, 'instinct_request', title.slice(0, 80), 'طلب جديد من المالك' + (fileId ? ' + ملف' : ''));
      return send(res, 200, { ok: true, id: rid, ref: 'REQ-' + String(rid).padStart(3, '0'), file_id: fileId }), true;
    }

    if (method === 'GET' && p[1] === 'file' && p[2]) {
      const r = D.db.prepare('SELECT * FROM instinct_files WHERE id=?').get(parseInt(p[2], 10));
      if (!r) throw nf('الملف غير موجود');
      const full = path.join(ROOM_DIR, path.basename(r.stored));
      if (!fs.existsSync(full)) throw nf('الملف غير موجود على السيرفر');
      log(u, 'instinct_download', r.name, 'تحميل ملف من صفحة الوكيل');
      res.writeHead(200, {
        'Content-Type': r.mime || 'application/octet-stream', 'Content-Length': fs.statSync(full).size,
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(r.name),
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store'
      });
      fs.createReadStream(full).pipe(res);
      return true;
    }

    throw nf('المسار غير موجود');
  }

  return false;
}

module.exports = { route, ensure, access, isOwner };
