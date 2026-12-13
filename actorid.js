'use strict';
// actorid.js — TEST ONLY (2026-12-13). Trusted actor identity for audit rows.
// WHY: fin_audit.extra carries `updated_by=...` as free text — a label, not identity. The app already knows
// who is acting: `sessions(token PRIMARY KEY, user_id NOT NULL, ...)`. So identity comes from the ACCOUNT,
// i.e. from the session the request arrived with, never from a field the writer can type.
// This module only ADDS rows to actor_log. It never touches fin_audit, operations, ledger, or their triggers.
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

function open(dbFile) {
  return new DatabaseSync(dbFile || path.join(__dirname, 'data', 'app.db'), { readOnly: false });
}

// Resolve a session token to the account behind it. Returns null when the token is unknown or expired.
function resolve(db, token) {
  if (!token) return null;
  try {
    const s = db.prepare('SELECT user_id, expires FROM sessions WHERE token=?').get(String(token));
    if (!s) return null;
    if (s.expires && Number(s.expires) < Date.now()) return null;
    const u = db.prepare('SELECT id, username, role, active FROM users WHERE id=?').get(s.user_id);
    if (!u) return null;
    return { user_id: u.id, username: u.username, role: u.role, active: Number(u.active) || 0 };
  } catch { return null; }
}

// Write one audit row. Identity comes from the session; when there is no session the row is recorded as a
// CLAIM with actor_verified=0 and bind_method='none' — it is never silently promoted to a verified actor.
function stamp(db, o) {
  const who = resolve(db, o.token);
  const at = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const row = {
    at,
    actor_id: who ? ('user:' + who.user_id) : (o.claimed || 'unknown'),
    actor_kind: who ? 'user' : 'claim',
    actor_verified: who ? 1 : 0,
    bind_method: who ? 'session' : 'none',
    surface: o.surface || 'test',
    action: String(o.action || ''),
    ref: o.ref == null ? null : String(o.ref),
    run_id: o.run_id || null,
    note: o.note || (who ? ('username=' + who.username + ';role=' + who.role) : 'no session — unverified claim'),
  };
  db.prepare(`INSERT INTO actor_log(at,actor_id,actor_kind,actor_verified,bind_method,surface,action,ref,run_id,note)
              VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(row.at, row.actor_id, row.actor_kind, row.actor_verified, row.bind_method, row.surface, row.action, row.ref, row.run_id, row.note);
  return row;
}

module.exports = { open, resolve, stamp };
