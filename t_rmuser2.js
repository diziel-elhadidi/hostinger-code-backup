const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db');
for (const un of ['tmp.shot.staff']) {
  const u = db.prepare('SELECT id FROM users WHERE username=?').get(un);
  if (u) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id); console.log(un, 'deleted:', db.prepare('DELETE FROM users WHERE id=?').run(u.id).changes); }
}
console.log('temp users left:', db.prepare("SELECT count(*) c FROM users WHERE username LIKE 'tmp.shot%'").get().c);
