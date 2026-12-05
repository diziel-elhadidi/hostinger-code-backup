#!/usr/bin/env node
'use strict';
// استرجاع حساب المالك من الشل فقط — مفيش أي واجهة ويب (قرار المالك 2026-12-05).
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const DB = process.env.DIZIEL_DB || path.join(__dirname, '..', 'ops-data', 'app.db');
const db = new DatabaseSync(DB);
const cmd = String(process.argv[2] || 'status').toLowerCase();
const un = String(process.argv[3] || '').trim().toLowerCase();
const now = new Date().toISOString();
const audit = (action, code, detail) => { try { db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(now, 'CLI', action, 'settings', code, JSON.stringify(detail || {})); } catch (e) { console.error('audit_failed', e.message); } };
const admins = () => db.prepare("SELECT username FROM users WHERE role='admin'").all().map(r => String(r.username).toLowerCase());
const owners = () => db.prepare('SELECT username FROM owner_accounts').all().map(r => String(r.username).toLowerCase());
if (cmd === 'status') { console.log(JSON.stringify({ db: DB, owners: owners(), admins: admins(), env: String(process.env.DIZIEL_SUPERADMIN || '') }, null, 2)); process.exit(0); }
if (cmd === 'set' || cmd === 'unset') {
  if (!un) { console.error('usage: owner-recover.js set|unset <username>'); process.exit(2); }
  const row = db.prepare("SELECT username FROM users WHERE LOWER(username)=? AND role='admin'").get(un);
  if (!row) { console.error('الحساب مش موجود كأدمن: ' + un); process.exit(3); }
  if (cmd === 'set') {
    const cur = owners().filter(n => n !== un);
    if (cur.length) { console.error('فيه مالك تاني معلّم بالفعل: ' + cur.join(',')); process.exit(4); }
    db.prepare('INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES(?,?,?,?)').run(row.username, 'CLI recovery ' + now, 'CLI', now);
    audit('owner_account_set', 'CLI:' + row.username, { via: 'CLI' });
  } else {
    const r = db.prepare('DELETE FROM owner_accounts WHERE LOWER(username)=?').run(un);
    audit('owner_account_unset', 'CLI:' + un, { via: 'CLI', changes: r.changes });
  }
  console.log(JSON.stringify({ ok: true, owners: owners() }));
  process.exit(0);
}
console.error('usage: owner-recover.js status | set <username> | unset <username>'); process.exit(2);
