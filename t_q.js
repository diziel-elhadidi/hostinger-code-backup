const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db', { readOnly: true });
const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r=>r.name);
console.log('ALL TABLES ('+names.length+'):', names.join(' '));
console.log('\n--- USERS ---');
for (const u of db.prepare("SELECT id,username,name,role,party,employee,active,phone,email FROM users ORDER BY id").all())
  console.log([u.id,u.username,u.name,u.role,u.party,u.employee,u.active,u.phone||'-',u.email||'-'].join(' | '));
