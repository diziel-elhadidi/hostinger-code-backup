const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db', { readOnly: true });
const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r=>r.name);
console.log('TABLES:', names.join(','));
for (const n of names) {
  if (/user|requ|trip|order|client|portal|ride/i.test(n)) {
    const cols = db.prepare(`PRAGMA table_info(${n})`).all().map(c=>c.name).join(',');
    let cnt = 0; try { cnt = db.prepare(`SELECT count(*) c FROM ${n}`).get().c; } catch(e){}
    console.log(`\n[${n}] rows=${cnt}\n  ${cols}`);
  }
}
