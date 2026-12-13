'use strict';
// سجل مرقّم للتواصل والأفعال (قرار DEC-157 / رسالة 72812304): كل رسالة أو إجراء ياخد رقم ثابت ACT-xxx
const D = require('./db');
D.db.exec(`CREATE TABLE IF NOT EXISTS nlog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  ref_kind TEXT,
  ref_no TEXT,
  actor TEXT,
  at TEXT NOT NULL
)`);
const pad = (n) => 'ACT-' + String(n).padStart(3, '0');
function add(b, by, bad) {
  const kind = String(b.kind || 'إجراء').trim().slice(0, 40);
  const body = String(b.body || '').trim().slice(0, 2000);
  if (!body) throw bad('النص مطلوب');
  const at = new Date().toISOString();
  const r = D.db.prepare('INSERT INTO nlog(kind,body,ref_kind,ref_no,actor,at) VALUES(?,?,?,?,?,?)')
    .run(kind, body, String(b.ref_kind || '').slice(0, 20), String(b.ref_no || '').slice(0, 40), String(by || ''), at);
  const id = Number(r.lastInsertRowid);
  D.db.prepare('UPDATE nlog SET code=? WHERE id=?').run(pad(id), id);
  return D.db.prepare('SELECT * FROM nlog WHERE id=?').get(id);
}
function list(limit) {
  const n = Math.min(Math.max(Number(limit) || 200, 1), 500);
  return {
    rows: D.db.prepare('SELECT * FROM nlog ORDER BY id DESC LIMIT ?').all(n),
    count: D.db.prepare('SELECT count(*) c FROM nlog').get().c,
    next: pad((D.db.prepare('SELECT coalesce(max(id),0) m FROM nlog').get().m) + 1),
  };
}
module.exports = { add, list, pad };
