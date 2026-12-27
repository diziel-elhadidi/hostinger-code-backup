'use strict';
// SCHEMA-MISSING-COLUMNS-29 — ٥ جداول مستخدمة في الكود مش موجودة في schema.sql،
// فبناء قاعدة من schema.sql لوحده بينتج قاعدة ناقصة (29 عمود).
// السلوك المقاس: بناء قاعدة من schema.sql وبعدها الكتابة في الخمس جداول.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

const root = path.join(__dirname, '..');
const db = new DatabaseSync(':memory:');
try { db.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8')); } catch (e) { ok(false, 'SCHEMA-MISSING-COLUMNS-29 · schema.sql بيتنفّذ على قاعدة فاضية', e && e.message); }
db.exec('PRAGMA foreign_keys=OFF');

const tables = ['debt_plans', 'debt_installments', 'debt_invoices', 'deposit_receipts', 'client_truck_asks'];
for (const t of tables) {
  let exists = false;
  try { exists = !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(t); } catch (e) { exists = false; }
  ok(exists, 'SCHEMA-MISSING-COLUMNS-29 · جدول ' + t + ' موجود في schema.sql');
  if (!exists) continue;
  // الكتابة الفعلية: الأعمدة الإلزامية (NOT NULL بلا افتراضي) بتتملى بقيمة من نوعها.
  let cols = [];
  try { cols = db.prepare('PRAGMA table_info("' + t + '")').all(); } catch (e) { cols = []; }
  const need = cols.filter((c) => c.notnull === 1 && c.dflt_value === null && !c.pk);
  const names = need.map((c) => '"' + c.name + '"');
  const vals = need.map((c) => (/INT|REAL|NUM/i.test(String(c.type)) ? 1 : 'x'));
  try {
    db.prepare('INSERT INTO "' + t + '" (' + names.join(',') + ') VALUES (' + need.map(() => '?').join(',') + ')').run(...vals);
    const n = db.prepare('SELECT count(*) c FROM "' + t + '"').get().c;
    ok(n === 1, 'SCHEMA-MISSING-COLUMNS-29 · الكتابة في ' + t + ' شغالة على قاعدة مبنية من schema.sql', 'rows=' + n);
  } catch (e) { ok(false, 'SCHEMA-MISSING-COLUMNS-29 · الكتابة في ' + t + ' شغالة على قاعدة مبنية من schema.sql', e && e.message); }
}
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
