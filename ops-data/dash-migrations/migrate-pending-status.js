'use strict';
// CH-105: يضيف «بانتظار موافقة المالك» لقيد CHECK على dash_items.status.
// بيبني الجدول من تعريفه الحالي نفسه (نفس الأعمدة والقيود)، ويرجّع الفهارس والتريجرات. ما بيغيرش ولا صف.
// التشغيل (على التيست):  node migrate-pending-status.js --db /path/app.db [--dry]
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const PENDING = 'بانتظار موافقة المالك';
const args = process.argv.slice(2);
const file = args[args.indexOf('--db') + 1];
const dry = args.includes('--dry');
const out = (o) => console.log(JSON.stringify(o, null, 1));
if (!args.includes('--db') || !file || !fs.existsSync(file)) { out({ aborted: true, error: 'اكتب --db ومسار القاعدة' }); process.exit(2); }

const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=OFF;');
const table = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='dash_items'").get();
if (!table) { out({ aborted: true, error: 'مفيش جدول dash_items' }); process.exit(2); }
if (table.sql.includes("'" + PENDING + "'")) { out({ already: true }); process.exit(0); }

const ddl = table.sql
  .replace(/CREATE TABLE\s+(IF NOT EXISTS\s+)?"?dash_items"?/i, 'CREATE TABLE dash_items_ch105')
  .replace(/(CHECK\s*\(\s*status\s+IN\s*\()/i, "$1'" + PENDING + "',");
if (!ddl.includes('dash_items_ch105') || !ddl.includes("'" + PENDING + "'")) { out({ aborted: true, error: 'تعريف الجدول مش بالشكل المتوقع', sql: table.sql }); process.exit(3); }

const extras = db.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='dash_items' AND type IN ('index','trigger') AND sql IS NOT NULL ORDER BY type").all().map((r) => r.sql);
const cols = db.prepare("PRAGMA table_xinfo('dash_items')").all().filter((c) => !c.hidden).map((c) => '"' + c.name + '"').join(',');
const count = (t) => db.prepare('SELECT count(*) c FROM ' + t).get().c;
const before = { items: count('dash_items'), events: count('dash_events'), extras: extras.length };
if (dry) { out({ dry: true, before }); process.exit(0); }

const backup = file + '.before-ch105';
if (fs.existsSync(backup)) { out({ aborted: true, error: 'فيه نسخة احتياطية قديمة بنفس الاسم: ' + backup }); process.exit(2); }
db.exec("VACUUM INTO '" + backup.replace(/'/g, "''") + "'");

db.exec('BEGIN IMMEDIATE');
try {
  db.exec(ddl);
  db.exec(`INSERT INTO dash_items_ch105 (${cols}) SELECT ${cols} FROM dash_items`);
  db.exec('DROP TABLE dash_items');   // DROP TABLE ما بيشغلش تريجرات الحذف
  db.exec('ALTER TABLE dash_items_ch105 RENAME TO dash_items');
  for (const s of extras) db.exec(s);
  const after = { items: count('dash_items'), events: count('dash_events') };
  if (after.items !== before.items || after.events !== before.events) throw new Error('العدد اتغير: ' + JSON.stringify({ before, after }));
  db.exec('COMMIT');
  out({ ok: true, backup, before, after });
} catch (e) {
  try { db.exec('ROLLBACK'); } catch (e2) { }
  out({ aborted: true, error: String((e && e.message) || e) }); process.exit(4);
}
