'use strict';
// مفتاح واحد: يمسح كل الصفوف المقترحة (sample=1) من كل الجداول اللي فيها العمود.
// التشغيل:  DATA_DIR=~/domains/test.diziel.app/ops-data node purge-sample.js [--dry]
const D = require('./db');
const dry = process.argv.includes('--dry');
const tables = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
let total = 0;
for (const t of tables) {
  let cols = []; try { cols = D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name); } catch (e) { continue; }
  if (!cols.includes('sample')) continue;
  const n = D.db.prepare('SELECT count(*) c FROM "' + t + '" WHERE sample=1').get().c;
  if (!n) continue;
  if (!dry) D.db.prepare('DELETE FROM "' + t + '" WHERE sample=1').run();
  total += n; console.log((dry ? 'سيمسح ' : 'اتمسح ') + t + ': ' + n);
}
console.log((dry ? 'إجمالي مقترح: ' : 'إجمالي اتمسح: ') + total);
