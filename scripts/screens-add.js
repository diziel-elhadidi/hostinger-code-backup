'use strict';
// 2026-12-19 (قرار main): شاشتين شغالتين كانتا ناقصة من الجرد — #/sysdec و#/accounts-import.
// السكربت بيضمن وجودهم بأرقام ثابتة (197/198) من غير ما يغيّر أي رقم موجود.
const { DatabaseSync } = require('node:sqlite');
const dbPath = (process.argv.find((a) => a.startsWith('--db=')) || '').slice(5);
if (!dbPath) { console.error('لازم --db=/path/app.db'); process.exit(2); }
const db = new DatabaseSync(dbPath);
db.exec('CREATE TABLE IF NOT EXISTS screens(screen_no INTEGER PRIMARY KEY, screen_name TEXT NOT NULL, file TEXT, created_at TEXT)');
const want = [[197, 'الإدارة · سجل القرارات /sysdec', 'sysdec.js'], [198, 'الإدارة · مسح القاعدة القديمة /accounts-import', 'accountsimport.js']];
let added = 0;
for (const [no, name, file] of want) {
  if (db.prepare('SELECT 1 FROM screens WHERE screen_name=?').get(name)) continue;
  let n = no; while (db.prepare('SELECT 1 FROM screens WHERE screen_no=?').get(n)) n++;
  db.prepare('INSERT INTO screens(screen_no, screen_name, file, created_at) VALUES(?,?,?,?)').run(n, name, file, new Date().toISOString());
  console.log('added', n, name); added++;
}
console.log(JSON.stringify({ added, total: db.prepare('SELECT COUNT(*) c FROM screens').get().c }));
