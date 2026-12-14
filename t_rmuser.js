const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db');
const u = db.prepare("SELECT id FROM users WHERE username='tmp.shot.client'").get();
if (u) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id); console.log('users deleted:', db.prepare('DELETE FROM users WHERE id=?').run(u.id).changes); }
console.log('offers ORD left:', db.prepare("SELECT count(*) c FROM offers WHERE code LIKE 'ORD-%'").get().c);
console.log('temp users left:', db.prepare("SELECT count(*) c FROM users WHERE username LIKE 'tmp.shot%'").get().c);
