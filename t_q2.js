const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db', { readOnly: true });
const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r=>r.name);
console.log('MATCH:', names.filter(n=>/order|ship|bol|party|trip/i.test(n)).join(' '));
for (const n of ['parties','orders']) {
  try {
    const cols = db.prepare(`PRAGMA table_info(${n})`).all().map(c=>c.name).join(',');
    console.log(`\n[${n}] ${cols}`);
  } catch(e) { console.log(n, 'ERR', e.message); }
}
try {
  console.log('\nCD-014/CD-002:');
  for (const p of db.prepare("SELECT * FROM parties WHERE code IN ('CD-014','CD-002')").all()) console.log(JSON.stringify(p).slice(0,600));
} catch(e){ console.log('parties err', e.message); }
try {
  console.log('\nlast orders:');
  for (const o of db.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 2").all()) console.log(JSON.stringify(o).slice(0,700));
} catch(e){ console.log('orders err', e.message); }
