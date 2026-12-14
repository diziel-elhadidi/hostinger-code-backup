const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db', { readOnly: true });
const u = db.prepare("SELECT username,salt,hash,totp_enabled,twofa_grace,party,role,perms,prefs FROM users WHERE id=192").get();
console.log(JSON.stringify({u:u.username, saltLen:u.salt&&u.salt.length, hashLen:u.hash&&u.hash.length, salt:u.salt, hash:u.hash, totp:u.totp_enabled, grace:u.twofa_grace, party:u.party, role:u.role, perms:u.perms, prefs:u.prefs}));
