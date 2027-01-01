'use strict';
// comppolicy.js — UJ-CP-1 «سياسة تعويضات معلنة» (WP-29)
// السياسة بتتكتب كمسودة، ومابتتحسبش سياسة معلنة غير لما تتنشر. النسخ القديمة بتفضل محفوظة
// (كل نسخة برقمها ومين نشرها وامتى) — عشان أي تعويض قديم يتحاسب على السياسة اللي كانت سارية وقتها.
//   GET  /api/compensation-policy            { current, history }
//   POST /api/compensation-policy            { text }        (مسودة)
//   POST /api/compensation-policy/publish    { text? }       (نشر)
const D = require('./db');
const ROLES = ['admin', 'executive'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS comp_policy(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version INTEGER NOT NULL,
    text TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'مسودة',
    published_at TEXT, published_by TEXT,
    drafted_at TEXT, drafted_by TEXT)`);
  _ready = true;
  return true;
}
function history() { ensure(); try { return D.db.prepare('SELECT * FROM comp_policy ORDER BY version DESC, id DESC').all(); } catch (e) { return []; } }
function current() { return history().find((r) => r.status === 'منشورة') || null; }
function draft() { return history().find((r) => r.status === 'مسودة') || null; }

function saveDraft(text, u) {
  ensure();
  if (ROLES.indexOf(String((u && u.role) || '')) < 0) throw forbid('سياسة التعويضات بتتكتب من الإدارة العليا بس');
  const t = String(text || '').trim();
  if (!t) throw err('نص السياسة مطلوب');
  const at = D.now(), by = (u && u.username) || 'system';
  const d = draft();
  if (d) { D.db.prepare('UPDATE comp_policy SET text=?,drafted_at=?,drafted_by=? WHERE id=?').run(t, at, by, d.id); return { ok: true, id: d.id, status: 'مسودة', updated: true }; }
  const id = Number(D.db.prepare("INSERT INTO comp_policy(version,text,status,drafted_at,drafted_by) VALUES(?,?, 'مسودة',?,?)").run(0, t, at, by).lastInsertRowid);
  return { ok: true, id, status: 'مسودة', updated: false };
}

function publish(text, u) {
  ensure();
  if (ROLES.indexOf(String((u && u.role) || '')) < 0) throw forbid('نشر سياسة التعويضات من الإدارة العليا بس');
  const d = draft();
  const t = String(text || (d && d.text) || '').trim();
  if (!t) throw err('مفيش مسودة تنشر — اكتب نص السياسة الأول');
  const at = D.now(), by = (u && u.username) || 'system';
  const lastVersion = history().reduce((m, r) => Math.max(m, +r.version || 0), 0);
  return D.tx(() => {
    D.db.prepare("UPDATE comp_policy SET status='مؤرشفة' WHERE status='منشورة'").run();
    let id;
    if (d) { D.db.prepare("UPDATE comp_policy SET version=?,text=?,status='منشورة',published_at=?,published_by=? WHERE id=?").run(lastVersion + 1, t, at, by, d.id); id = d.id; }
    else { id = Number(D.db.prepare("INSERT INTO comp_policy(version,text,status,published_at,published_by,drafted_at,drafted_by) VALUES(?,?,'منشورة',?,?,?,?)").run(lastVersion + 1, t, at, by, at, by).lastInsertRowid); }
    try { D.audit(by, 'comp_policy_publish', 'comp_policy', String(id), { version: lastVersion + 1 }); } catch (e) { }
    return { ok: true, id, version: lastVersion + 1, status: 'منشورة', published_at: at };
  });
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'compensation-policy') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET') { send(ctx.res, 200, { current: current(), history: history() }); return true; }
  if (method === 'POST' && p[1] === 'publish') { const b = await readBody(ctx.req, 32768); send(ctx.res, 200, publish(b && b.text, u)); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 32768); send(ctx.res, 200, saveDraft(b && b.text, u)); return true; }
  return false;
}

module.exports = { ensure, history, current, draft, saveDraft, publish, route, ROLES };
