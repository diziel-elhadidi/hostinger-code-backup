'use strict';
const D = require('./db'); const fs = require('fs'); const crypto = require('crypto');
const dbPath = D.db.location();
const stamp = process.env.SC_STAMP || '20261205-1335';
const bak = dbPath.replace(/app\.db$/, '') + 'app.db.bak-supplierclass-' + stamp;
if (!fs.existsSync(bak)) { D.db.exec("VACUUM INTO '" + bak + "'"); try { fs.chmodSync(bak, 0o600); } catch (e) { } }
const sha = crypto.createHash('sha256').update(fs.readFileSync(bak)).digest('hex');
const tables = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name).filter(t => !/^sqlite_/.test(t));
const snap = () => { const o = {}; for (const t of tables) { try { o[t] = D.db.prepare('SELECT COUNT(*) c FROM "' + t + '"').get().c; } catch (e) { o[t] = 'ERR'; } } return o; };
const colsBefore = D.db.prepare('PRAGMA table_info(parties)').all().map(c => c.name);
const before = snap();
const add = ['supplier_class', 'transport_license', 'commercial_reg'].filter(c => !colsBefore.includes(c));
for (const c of add) D.db.exec('ALTER TABLE parties ADD COLUMN ' + c + ' TEXT');
const colsAfter = D.db.prepare('PRAGMA table_info(parties)').all().map(c => c.name);
const after = snap();
const diffRows = Object.keys(before).filter(t => before[t] !== after[t]).map(t => t + ':' + before[t] + '->' + after[t]);
const lost = colsBefore.filter(c => !colsAfter.includes(c));
console.log(JSON.stringify({
  db: dbPath, backup: bak, backup_sha256: sha, backup_bytes: fs.statSync(bak).size,
  cols_before: colsBefore.length, cols_after: colsAfter.length, added: add, lost_columns: lost,
  tables: tables.length, row_diffs: diffRows,
  suppliers: D.db.prepare("SELECT COUNT(*) c FROM parties WHERE 1=1" + D.noTest('parties') + " AND type='مورد'").get().c,
  null_class: D.db.prepare("SELECT COUNT(*) c FROM parties WHERE 1=1" + D.noTest('parties') + " AND supplier_class IS NULL").get().c
}, null, 1));
