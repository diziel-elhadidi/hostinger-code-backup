
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db');
const r = db.prepare("UPDATE users SET totp_enabled=0, totp_secret=NULL, totp_last=NULL WHERE username='tmp.shot.client'").run();
console.log('updated', r.changes);
const u = db.prepare("SELECT id,username,totp_enabled FROM users WHERE username='tmp.shot.client'").get();
console.log(JSON.stringify(u));
