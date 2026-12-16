'use strict';
// H12: توليد منح الأدوار من قوايم meta.js الحالية — صف لكل (دور × كيان × فعل) في caps، subject = 'role:<الدور>'.
// مدير القسم بياخد قوايم دوره المحوَّل (اللي شايفه النهاردة). بيضيف الناقص بس: صف اتسحب قبل كده ما بيرجعش.
const M = require('./meta'); const R = require('./roles');
const CAP_OF = { read: 'view', create: 'create', update: 'edit', del: 'delete' };
const ROLE_NAMES = () => [...new Set([...R.BASE, ...Object.keys(R.LEAD), ...R.NAMED, ...R.EXT])];
function rows() {
  const out = [];
  for (const role of ROLE_NAMES()) {
    const conv = R.normalizeRole(role).role;
    for (const [k, def] of Object.entries(M.entities)) for (const [a, cap] of Object.entries(CAP_OF)) if ((def[a] || []).includes(conv)) out.push({ subject: 'role:' + role, cap: 'screen:' + k + ':' + cap });
  }
  return out;
}
function seed(db, { apply = false, by = 'h12-seed', at = new Date().toISOString() } = {}) {
  const has = db.prepare('SELECT 1 FROM caps WHERE subject=? AND cap=? LIMIT 1');
  const missing = rows().filter((r) => !has.get(r.subject, r.cap));
  if (apply && missing.length) {
    const ins = db.prepare('INSERT INTO caps(subject,cap,granted_by,granted_at,expires_at,note) VALUES(?,?,?,?,NULL,?)');
    db.exec('BEGIN'); try { for (const r of missing) ins.run(r.subject, r.cap, by, at, 'h12-seed'); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  return { total: rows().length, missing: missing.length, applied: apply ? missing.length : 0 };
}
module.exports = { rows, seed, ROLE_NAMES, CAP_OF };
