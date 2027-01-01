'use strict';
// govmeetings.js — UJ-GV-1 «اجتماعات وقراراتها» (WP-27 حوكمة الشركاء)
// كل اجتماع بيتسجل بتاريخه وحاضريه ومحضره، وقراراته بتتسجل على الاجتماع نفسه.
// الاجتماع مابيتعتمدش من غير محضر، وبعد الاعتماد بيتقفل: مفيش تعديل ولا قرار جديد عليه.
//   GET  /api/gov-meetings                 { rows }
//   POST /api/gov-meetings                 { date, title, attendees?, agenda?, minutes? }
//   POST /api/gov-meetings/:id/approve     {}
//   POST /api/gov-meetings/:id/decisions   { text, owner?, due? }
const D = require('./db');
const APPROVE_ROLES = ['admin', 'executive'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const day = (v) => String(v || '').slice(0, 10);

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS gov_meetings(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL, title TEXT NOT NULL,
    attendees TEXT, agenda TEXT, minutes TEXT,
    status TEXT NOT NULL DEFAULT 'مسودة',
    created_at TEXT, created_by TEXT, approved_at TEXT, approved_by TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS gov_meeting_decisions(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_id INTEGER NOT NULL, text TEXT NOT NULL,
    owner TEXT, due TEXT, status TEXT NOT NULL DEFAULT 'مفتوح',
    created_at TEXT, created_by TEXT)`);
  _ready = true;
  return true;
}
const rowOf = (id) => { ensure(); try { return D.db.prepare('SELECT * FROM gov_meetings WHERE id=?').get(+id) || null; } catch (e) { return null; } };
const decisionsOf = (id) => { ensure(); try { return D.db.prepare('SELECT * FROM gov_meeting_decisions WHERE meeting_id=? ORDER BY id').all(+id); } catch (e) { return []; } };
function list() {
  ensure();
  try { return D.db.prepare('SELECT * FROM gov_meetings ORDER BY date DESC, id DESC').all().map((r) => Object.assign({}, r, { decisions: decisionsOf(r.id) })); } catch (e) { return []; }
}
function create(body, u) {
  ensure();
  const d = day(body && body.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw err('تاريخ الاجتماع مطلوب (YYYY-MM-DD)');
  const title = String((body && body.title) || '').trim().slice(0, 200);
  if (!title) throw err('عنوان الاجتماع مطلوب');
  const at = D.now(), by = (u && u.username) || 'system';
  const id = Number(D.db.prepare("INSERT INTO gov_meetings(date,title,attendees,agenda,minutes,status,created_at,created_by) VALUES(?,?,?,?,?,'مسودة',?,?)")
    .run(d, title, String((body && body.attendees) || '').slice(0, 500) || null, String((body && body.agenda) || '').slice(0, 4000) || null, String((body && body.minutes) || '').slice(0, 20000) || null, at, by).lastInsertRowid);
  try { D.audit(by, 'gov_meeting_create', 'gov_meetings', String(id), { date: d, title }); } catch (e) { }
  return { ok: true, id, date: d, title, status: 'مسودة' };
}
function addDecision(id, body, u) {
  ensure();
  const m = rowOf(id); if (!m) throw nf('الاجتماع غير موجود');
  if (m.status === 'معتمد') throw err('الاجتماع معتمد ومتقفل — مفيش قرارات جديدة عليه');
  const t = String((body && body.text) || '').trim();
  if (!t) throw err('نص القرار مطلوب');
  const at = D.now(), by = (u && u.username) || 'system';
  const did = Number(D.db.prepare("INSERT INTO gov_meeting_decisions(meeting_id,text,owner,due,status,created_at,created_by) VALUES(?,?,?,?,'مفتوح',?,?)")
    .run(+id, t.slice(0, 2000), String((body && body.owner) || '').slice(0, 80) || null, day(body && body.due) || null, at, by).lastInsertRowid);
  try { D.audit(by, 'gov_meeting_decision', 'gov_meetings', String(id), { decision: did }); } catch (e) { }
  return { ok: true, id: did, meeting_id: +id, status: 'مفتوح' };
}
function approve(id, u) {
  ensure();
  const m = rowOf(id); if (!m) throw nf('الاجتماع غير موجود');
  if (APPROVE_ROLES.indexOf(String((u && u.role) || '')) < 0) throw forbid('اعتماد الاجتماع من الإدارة العليا بس');
  if (m.status === 'معتمد') return { ok: true, id: m.id, status: 'معتمد', already: true };
  if (!String(m.minutes || '').trim()) throw err('مفيش محضر — الاجتماع مابيتعتمدش من غير محضر');
  const at = D.now(), by = (u && u.username) || 'system';
  D.db.prepare("UPDATE gov_meetings SET status='معتمد', approved_at=?, approved_by=? WHERE id=?").run(at, by, m.id);
  try { D.audit(by, 'gov_meeting_approve', 'gov_meetings', String(m.id), {}); } catch (e) { }
  return { ok: true, id: m.id, status: 'معتمد', approved_at: at };
}
async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'gov-meetings') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET' && p[1]) { const m = rowOf(p[1]); if (!m) throw nf('الاجتماع غير موجود'); send(ctx.res, 200, Object.assign({}, m, { decisions: decisionsOf(m.id) })); return true; }
  if (method === 'GET') { send(ctx.res, 200, { rows: list() }); return true; }
  if (method === 'POST' && p[1] && p[2] === 'approve') { send(ctx.res, 200, approve(p[1], u)); return true; }
  if (method === 'POST' && p[1] && p[2] === 'decisions') { const b = await readBody(ctx.req, 16384); send(ctx.res, 200, addDecision(p[1], b, u)); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 32768); send(ctx.res, 200, create(b, u)); return true; }
  return false;
}
module.exports = { ensure, list, rowOf, decisionsOf, create, addDecision, approve, route, APPROVE_ROLES };
