'use strict';
// 2026-12-19 (DEF-02): #/entity مش شاشة — pageEntity محتاجة مفتاح كيان. بتتشال من الجرد.
const { DatabaseSync } = require('node:sqlite');
const dbPath = (process.argv.find((a) => a.startsWith('--db=')) || '').slice(5);
if (!dbPath) { console.error('لازم --db=/path/app.db'); process.exit(2); }
const db = new DatabaseSync(dbPath);
const rows = db.prepare("SELECT screen_no, screen_name FROM screens WHERE screen_name LIKE '%/entity%' OR screen_name = 'pageEntity'").all();
for (const r of rows) console.log('removing', r.screen_no, r.screen_name);
if (rows.length) db.prepare("DELETE FROM screens WHERE screen_no IN (" + rows.map((r) => r.screen_no).join(',') + ")").run();
console.log(JSON.stringify({ removed: rows.length, total: db.prepare('SELECT COUNT(*) c FROM screens').get().c }));
