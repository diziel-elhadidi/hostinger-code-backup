'use strict';
// ============================================================================
// customs.js — بند UJ-NEW-27 «التخليص الجمركي — خدمة خارج المنصة بالتنسيق مع مكاتب تخليص»
//   ديزل مش بتخلّص بنفسها: بتنسّق مع مكتب تخليص خارجي. فالسجل هنا بيوثّق التنسيق:
//   المكتب · رقم البيان · الحالة · الرسوم (خدمة خارجية بتتحمّل على العميل أو الشركة) · مينفتح ومينيقفل.
//   كل حركة بتتسجل في pallet-moves-شبيه: سطر تاريخ (customs_events) — مفيش تعديل صامت.
//
//   GET  /api/customs?op=&status=        السجلات
//   GET  /api/customs/:id                سجل + تاريخه
//   POST /api/customs                    فتح تنسيق جديد {operation, office, declaration_no, fees, bearer, due_at, note}
//   POST /api/customs/:id/status         {status, note} — تحديث الحالة (بتتسجل في التاريخ)
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit };
  try { ensure(); } catch (e) { console.error('customs.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS customs_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, office TEXT NOT NULL,
    declaration_no TEXT, status TEXT NOT NULL DEFAULT 'بانتظار الأوراق', fees REAL NOT NULL DEFAULT 0,
    bearer TEXT, due_at TEXT, note TEXT, opened_by TEXT, opened_at TEXT, closed_at TEXT, updated_at TEXT)`);
  x.db.exec(`CREATE TABLE IF NOT EXISTS customs_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, job INTEGER NOT NULL, kind TEXT NOT NULL, at TEXT, by TEXT, note TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_customs_op ON customs_jobs(operation, status)');
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_customs_events ON customs_events(job, id)');
}
const STATUSES = ['بانتظار الأوراق', 'مقدّم للمكتب', 'تحت الفحص', 'فسح', 'معطّل — غرامة', 'ملغي'];
const BEARERS = ['العميل', 'الشركة'];
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();

function open(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const op = String(input.operation || '').trim();
  const office = String(input.office || '').trim();
  if (!op) { const e = new Error('النقلة مطلوبة'); e.status = 400; throw e; }
  if (!office) { const e = new Error('مكتب التخليص مطلوب — الخدمة بتتم بالتنسيق مع مكتب خارجي'); e.status = 400; throw e; }
  const fees = Number(input.fees || 0);
  if (!(fees >= 0)) { const e = new Error('الرسوم لازم تكون صفر أو أكتر'); e.status = 400; throw e; }
  const bearer = input.bearer ? String(input.bearer) : 'العميل';
  if (!BEARERS.includes(bearer)) { const e = new Error('جهة تحمّل الرسوم: ' + BEARERS.join(' أو ')); e.status = 400; throw e; }
  const open_ = x.db.prepare("SELECT id FROM customs_jobs WHERE operation=? AND status NOT IN ('فسح','ملغي')").get(op);
  if (open_) { const e = new Error('فيه تنسيق تخليص مفتوح بالفعل للنقلة ' + op + ' — اقفله الأول'); e.status = 409; throw e; }
  const at = nowIso(x);
  const id = x.db.prepare('INSERT INTO customs_jobs(operation,office,declaration_no,status,fees,bearer,due_at,note,opened_by,opened_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(op, office, input.declaration_no ? String(input.declaration_no) : null, STATUSES[0], Math.round(fees * 100) / 100, bearer, input.due_at ? String(input.due_at) : null, input.note ? String(input.note) : null, WHO(user), at, at).lastInsertRowid;
  x.db.prepare('INSERT INTO customs_events(job,kind,at,by,note) VALUES(?,?,?,?,?)').run(id, 'فتح تنسيق', at, WHO(user), office);
  try { x.audit(WHO(user), 'customs_open', 'operations', op, { office, fees, bearer }); } catch (e) { }
  return get(id);
}

function get(id) {
  const x = DB(); ensure();
  const j = x.db.prepare('SELECT * FROM customs_jobs WHERE id=?').get(Number(id));
  if (!j) { const e = new Error('سجل التخليص غير موجود'); e.status = 404; throw e; }
  j.events = x.db.prepare('SELECT * FROM customs_events WHERE job=? ORDER BY id').all(j.id);
  return j;
}

function setStatus(id, status, note, user) {
  const x = DB(); ensure();
  const j = get(id);
  const st = String(status || '').trim();
  if (!STATUSES.includes(st)) { const e = new Error('حالة غير معروفة. المقبول: ' + STATUSES.join(' · ')); e.status = 400; throw e; }
  if (j.status === 'ملغي' || j.status === 'فسح') { const e = new Error('السجل مقفول (' + j.status + ') — مفيش تغيير حالة عليه'); e.status = 409; throw e; }
  const at = nowIso(x);
  const closed = (st === 'فسح' || st === 'ملغي') ? at : null;
  x.db.prepare('UPDATE customs_jobs SET status=?, closed_at=?, note=COALESCE(?,note), updated_at=? WHERE id=?').run(st, closed, note ? String(note) : null, at, j.id);
  x.db.prepare('INSERT INTO customs_events(job,kind,at,by,note) VALUES(?,?,?,?,?)').run(j.id, st, at, WHO(user), note ? String(note) : null);
  try { x.audit(WHO(user), 'customs_status', 'operations', j.operation, { from: j.status, to: st, note: note || null }); } catch (e) { }
  return get(j.id);
}

function list(opts) {
  opts = opts || {}; const x = DB(); ensure();
  let sql = 'SELECT * FROM customs_jobs WHERE 1=1'; const a = [];
  if (opts.op) { sql += ' AND operation=?'; a.push(String(opts.op)); }
  if (opts.status) { sql += ' AND status=?'; a.push(String(opts.status)); }
  sql += ' ORDER BY id DESC LIMIT 500';
  const rows = x.db.prepare(sql).all(...a);
  const fees = rows.reduce((s, r) => s + Number(r.fees || 0), 0);
  return { count: rows.length, fees_total: Math.round(fees * 100) / 100, rows };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'customs') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'reviewer', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'data', 'fleet_mgr'];
  const WRITE = ['admin', 'executive', 'operations', 'ops_mgr', 'data'];
  if (!SEE.includes(role)) throw forbid('التخليص الجمركي للتشغيل والإدارة');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && !p[1]) return send(res, 200, list({ op: url.searchParams.get('op'), status: url.searchParams.get('status') })), true;
  if (method === 'GET' && p[1]) return send(res, 200, get(p[1])), true;
  if (method === 'POST' && !p[1]) { if (!WRITE.includes(role)) throw forbid('فتح تنسيق تخليص للتشغيل'); const b = await readBody(req); return send(res, 200, open(b, u)), true; }
  if (method === 'POST' && p[2] === 'status') { if (!WRITE.includes(role)) throw forbid('تحديث حالة التخليص للتشغيل'); const b = await readBody(req); return send(res, 200, setStatus(p[1], b.status, b.note, u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, open, get, setStatus, list, STATUSES, BEARERS };
