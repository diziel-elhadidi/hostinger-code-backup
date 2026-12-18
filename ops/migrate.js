'use strict';
// ops/migrate.js — منفّذ migrations لمرة واحدة. الاستخدام: node ops/migrate.js <file.sql> <name> <sha>
// بيشتغل من جوه شجرة النشر عشان envguard يقبله، وبيسجل في schema_migrations.
const fs = require('fs'), path = require('path');
const D = require(path.join(__dirname, '..', 'db.js'));
const [, , file, name, sha] = process.argv;
if (!file || !name) { console.log('FAIL usage'); process.exit(2); }
D.db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY, applied_at TEXT, sha TEXT)');
const done = (() => { try { return D.db.prepare('SELECT name FROM schema_migrations WHERE name=?').get(name); } catch (e) { return null; } })();
if (done) { console.log('SKIP'); process.exit(0); }
const sql = fs.readFileSync(file, 'utf8');
try {
  D.db.exec('BEGIN');
  D.db.exec(sql);
  D.db.prepare('INSERT INTO schema_migrations(name,applied_at,sha) VALUES(?,?,?)').run(name, new Date().toISOString(), sha || '');
  D.db.exec('COMMIT');
  console.log('OK');
} catch (e) {
  try { D.db.exec('ROLLBACK'); } catch (_) { }
  console.log('FAIL ' + e.message);
  process.exit(1);
}
