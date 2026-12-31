'use strict';
// ============================================================================
// kaapproval.js — بند UJ-KA-11 «مين يعتمد شروط العميل الكبير»
//   التعريف المعتمد (قرار main ٣١/١٢): البند مش سقف ائتمان (قرار ٠٤٦ قافل السقوف)،
//   هو **مسار اعتماد سعر خاص أو استثناء لعميل كبير**: مين بيطلبه · مين بيعتمده · وبيتسجل مين اعتمد وامتى.
//   القاعدة: الاعتماد لمدير النظام/التنفيذي بس (محمد أو الأدمن) — ومفيش اعتماد لطلب قدّمه نفس المعتمد.
//
//   POST /api/ka-approval {client, kind, value, reason}   طلب سعر خاص/استثناء
//   POST /api/ka-approval/:id/approve {note}              اعتماد (أدمن/تنفيذي)
//   POST /api/ka-approval/:id/reject {note}               رفض بسبب
//   GET  /api/ka-approval?client=&status=                 الطلبات
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit };
  try { ensure(); } catch (e) { console.error('kaapproval.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS ka_approvals (
    id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, kind TEXT NOT NULL, value TEXT,
    reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'بانتظار الاعتماد',
    requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_ka_client ON ka_approvals(client, status)');
}
const KINDS = ['سعر خاص', 'استثناء'];
const APPROVERS = ['admin', 'executive'];   // محمد أو الأدمن
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();

function request(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const client = String(input.client || '').trim();
  if (!client) { const e = new Error('العميل مطلوب'); e.status = 400; throw e; }
  const kind = String(input.kind || '').trim();
  if (!KINDS.includes(kind)) { const e = new Error('نوع الطلب: ' + KINDS.join(' أو ')); e.status = 400; throw e; }
  const reason = String(input.reason || '').trim();
  if (reason.length < 5) { const e = new Error('سبب السعر الخاص/الاستثناء مكتوب إجباري (٥ أحرف على الأقل)'); e.status = 400; throw e; }
  const at = nowIso(x);
  const id = x.db.prepare('INSERT INTO ka_approvals(client,kind,value,reason,status,requested_by,requested_at) VALUES(?,?,?,?,?,?,?)')
    .run(client, kind, input.value != null ? String(input.value) : null, reason, 'بانتظار الاعتماد', WHO(user), at).lastInsertRowid;
  try { x.audit(WHO(user), 'ka_special_request', 'parties', client, { kind, value: input.value != null ? input.value : null, reason }); } catch (e) { }
  return get(id);
}

function get(id) {
  const x = DB(); ensure();
  const r = x.db.prepare('SELECT * FROM ka_approvals WHERE id=?').get(Number(id));
  if (!r) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  return r;
}

function decide(id, user, ok, note) {
  const x = DB(); ensure();
  const r = get(id);
  if (r.status !== 'بانتظار الاعتماد') { const e = new Error('الطلب اتحسم بالفعل (' + r.status + ')'); e.status = 409; throw e; }
  const role = String((user && user.role) || '');
  if (!APPROVERS.includes(role)) { const e = new Error('اعتماد شروط العميل الكبير لمدير النظام أو التنفيذي بس'); e.status = 403; throw e; }
  if (String(r.requested_by) === String(WHO(user))) { const e = new Error('مينفعش تعتمد طلب انت اللي قدّمته'); e.status = 403; throw e; }
  if (!ok && !String(note || '').trim()) { const e = new Error('الرفض لازم يكون بسب مكتوب'); e.status = 400; throw e; }
  const at = nowIso(x);
  x.db.prepare('UPDATE ka_approvals SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?')
    .run(ok ? 'معتمد' : 'مرفوض', WHO(user), at, note ? String(note) : null, r.id);
  try { x.audit(WHO(user), ok ? 'ka_special_approved' : 'ka_special_rejected', 'parties', r.client, { kind: r.kind, value: r.value, note: note || null, requested_by: r.requested_by }); } catch (e) { }
  return get(r.id);
}

function list(opts) {
  opts = opts || {}; const x = DB(); ensure();
  let sql = 'SELECT * FROM ka_approvals WHERE 1=1'; const a = [];
  if (opts.client) { sql += ' AND client=?'; a.push(String(opts.client)); }
  if (opts.status) { sql += ' AND status=?'; a.push(String(opts.status)); }
  sql += ' ORDER BY id DESC LIMIT 500';
  const rows = x.db.prepare(sql).all(...a);
  return { count: rows.length, rows };
}

// آخر سعر خاص معتمد لعميل — اللي بيتقرا وقت التسعير
function approvedFor(client) {
  const x = DB(); ensure();
  const r = x.db.prepare("SELECT * FROM ka_approvals WHERE client=? AND kind='سعر خاص' AND status='معتمد' ORDER BY id DESC LIMIT 1").get(String(client || ''));
  return r || null;
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'ka-approval') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'executive', 'sales', 'sales_mgr', 'accountant', 'acc_mgr', 'ops_mgr', 'reviewer'];
  if (!SEE.includes(role)) throw forbid('اعتماد شروط العملاء الكبار للإدارة والمبيعات والحسابات');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && !p[1]) return send(res, 200, list({ client: url.searchParams.get('client'), status: url.searchParams.get('status') })), true;
  if (method === 'GET' && p[1]) return send(res, 200, get(p[1])), true;
  if (method === 'POST' && !p[1]) { const b = await readBody(req); return send(res, 200, request(b, u)), true; }
  if (method === 'POST' && p[2] === 'approve') { const b = await readBody(req); return send(res, 200, decide(p[1], u, true, b.note)), true; }
  if (method === 'POST' && p[2] === 'reject') { const b = await readBody(req); return send(res, 200, decide(p[1], u, false, b.note)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, request, decide, get, list, approvedFor, KINDS, APPROVERS };
