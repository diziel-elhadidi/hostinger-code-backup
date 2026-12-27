'use strict';
// schema-builds-clean — بناء قاعدة فاضية من schema.sql لازم ينجح، ومفيش عمود مكرر في أي جدول.
// العيب (على 64f7cf41): CREATE TABLE "operations" كان فيه load_started_at · unload_arrived_at ·
//   unload_started_at · unload_done_at **مكررين** ⇒ SQLite بيرمي «duplicate column name»
//   ⇒ قالب الدرّيل مايتجددش ⇒ الرانز بتستخدم قالب قديم (DRILL-TEMPLATE-CACHE-MAKES-RUNS-NON-REPRODUCIBLE).
//   node test/schema-builds-clean.behavior.test.cjs
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const sql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const dbFile = path.join(os.tmpdir(), 'schema-clean-' + process.pid + '.db');
try { fs.rmSync(dbFile, { force: true }); } catch (e) { }

let err = null;
try {
  const db = new DatabaseSync(dbFile);
  db.exec(sql);
  db.close();
} catch (e) { err = (e && e.message) || String(e); }

ok(!err, 'schema-builds-clean: بناء قاعدة فاضية من schema.sql نجح', err);

if (!err) {
  const db = new DatabaseSync(dbFile);
  // مفيش عمود بنفس الاسم مرتين في أي جدول
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  const dups = [];
  for (const t of tables) {
    const cols = db.prepare('PRAGMA table_info("' + String(t).replace(/"/g, '""') + '")').all().map((c) => c.name);
    const seen = new Set(), d = new Set();
    for (const c of cols) { if (seen.has(c)) d.add(c); seen.add(c); }
    if (d.size) dups.push({ table: t, cols: [...d] });
  }
  ok(dups.length === 0, 'schema-builds-clean: مفيش عمود مكرر في أي جدول', dups.slice(0, 3));
  const ops = db.prepare('PRAGMA table_info("operations")').all().map((c) => c.name);
  const want = ['load_started_at', 'unload_arrived_at', 'unload_started_at', 'unload_done_at'];
  const missing = want.filter((c) => !ops.includes(c));
  ok(missing.length === 0, 'schema-builds-clean: الأعمدة اللي كانت مكررة موجودة كلها في operations', missing);
  const counts = want.map((c) => ops.filter((x) => x === c).length);
  ok(counts.every((n) => n === 1), 'schema-builds-clean: كل عمود منهم ظاهر مرة واحدة', counts);
  db.close();
}
try { fs.rmSync(dbFile, { force: true }); } catch (e) { }

console.log('\n' + (fail ? '✗' : '✓') + ' schema-builds-clean: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
