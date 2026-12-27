'use strict';
// UJ-DB-TRIG-01 — «٤ triggers حذف معطوبين على برود — الحذف على ٤ جداول بيفشل».
// السلوك المقاس: قاعدة مبنية من schema.sql، وفي كل جدول عليه trigger تدقيق حذف (del_audit_*)
// بندخل صف ونمسحه — الحذف لازم ينجح.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

const root = path.join(__dirname, '..');
// IT_DB_PATH: قياس على نسخة من قاعدة (برود) — النسخة بتتقرا للقراءة والكتابة في /tmp مش على الأصل.
const DB_PATH = process.env.IT_DB_PATH || '';
const db = DB_PATH ? new DatabaseSync(DB_PATH) : new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=OFF');
if (!DB_PATH) { try { db.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8')); } catch (e) { ok(false, 'UJ-DB-TRIG-01 · schema.sql بيتنفّذ', e && e.message); } }

const trigs = db.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type='trigger' AND name LIKE 'del_audit_%' ORDER BY tbl_name").all();
ok(trigs.length > 0, 'UJ-DB-TRIG-01 · فيه triggers تدقيق حذف في schema.sql', 'count=' + trigs.length);

for (const t of trigs) {
  const tbl = t.tbl_name;
  let cols = [];
  try { cols = db.prepare('PRAGMA table_info("' + tbl + '")').all(); } catch (e) { cols = []; }
  const need = cols.filter((c) => c.notnull === 1 && c.dflt_value === null && !c.pk);
  const names = need.map((c) => '"' + c.name + '"');
  const vals = need.map((c) => (/INT|REAL|NUM/i.test(String(c.type)) ? 1 : 'x'));
  let res = '', skipped = '';
  try {
    const sql = names.length
      ? 'INSERT INTO "' + tbl + '" (' + names.join(',') + ') VALUES (' + need.map(() => '?').join(',') + ')'
      : 'INSERT INTO "' + tbl + '" DEFAULT VALUES';
    const id = db.prepare(sql).run(...vals);
    db.prepare('DELETE FROM "' + tbl + '" WHERE rowid=?').run(id.lastInsertRowid);
    res = 'ok';
  } catch (e) { res = String((e && e.message) || e); }
  if (/required|مطلوب|NOT NULL/.test(res) && !/delete|trigger/i.test(res)) { console.log('SKIP ' + tbl + ' — الإدخال ممنوع بقاعدة عمل: ' + res); continue; }
  ok(res === 'ok', 'UJ-DB-TRIG-01 · الحذف في ' + tbl + ' بينجح (trigger ' + t.name + ')', res);
}
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
