const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db');
const code = 'ORD-2026-000001';
const o = db.prepare('SELECT id,code,client,status,created_by FROM offers WHERE code=?').get(code);
console.log('offer:', JSON.stringify(o));
if (o) { const r = db.prepare('DELETE FROM offers WHERE id=?').run(o.id); console.log('deleted offers rows:', r.changes); }
const u = db.prepare("SELECT id FROM users WHERE username='tmp.shot.client'").get();
if (u) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id); const r2 = db.prepare('DELETE FROM users WHERE id=?').run(u.id); console.log('deleted temp user rows:', r2.changes); }
console.log('remaining offers:', db.prepare('SELECT count(*) c FROM offers WHERE code=?').get(code).c, '| remaining temp user:', db.prepare("SELECT count(*) c FROM users WHERE username='tmp.shot.client'").get().c);
