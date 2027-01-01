'use strict';
// ops/migrate.js — منفّذ migrations لمرة واحدة. الاستخدام: node ops/migrate.js <file.sql> <name> <sha>
// بيشتغل من جوه شجرة النشر عشان envguard يقبله. الجدول schema_migrations موجود بالفعل
// بأعمدة: name · file_md5 · applied_at · status · applied_by · note — بنستخدمه زي ما هو.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const D = require(path.join(__dirname, '..', 'db.js'));
const [, , file, name, sha] = process.argv;
if (!file || !name) { console.log('FAIL usage'); process.exit(2); }
const sql = fs.readFileSync(file, 'utf8');
const md5 = crypto.createHash('md5').update(sql).digest('hex');
const done = (() => {
  try { return D.db.prepare("SELECT name FROM schema_migrations WHERE name=? AND status='applied'").get(name); } catch (e) { return null; }
})();
if (done) { console.log('SKIP'); process.exit(0); }
try {
  D.db.exec('BEGIN');
  D.db.exec(sql);
  D.db.prepare("INSERT INTO schema_migrations(name,file_md5,applied_at,status,applied_by,note) VALUES(?,?,?,'applied',?,?)")
    .run(name, md5, new Date().toISOString(), 'deploy:' + (sha || ''), 'auto-applied by ops/migrate.js');
  D.db.exec('COMMIT');
  console.log('OK');
} catch (e) {
  try { D.db.exec('ROLLBACK'); } catch (_) { }
  console.log('FAIL ' + e.message);
  process.exit(1);
}
