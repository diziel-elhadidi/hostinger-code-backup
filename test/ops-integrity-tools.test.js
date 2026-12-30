'use strict';
// test/ops-integrity-tools.test.js — 2026-12-22 · نزاهة البيانات والترحيلات (طلب main)
//
// تلات أدوات جديدة:
//   ops/integrity-audit.js   — قيود المفاتيح الأجنبية والصفوف اليتيمة (قراءة بس)
//   ops/migrations-audit.js  — كل ALTER ADD COLUMN محمي بـPRAGMA (يتشغل مرة وألف بأمان)
//   ops/prove-ops-items.sh   — إثبات بنود السيرفر بأمر واحد وجدول نتيجة
//
// بيفشل على الكود القديم (مفيش الأدوات) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ---------- ١) نزاهة البيانات ----------
let IA = null;
try { IA = require(path.join(ROOT, 'ops', 'integrity-audit')); } catch (e) { IA = null; }
ok(!!IA && typeof IA.audit === 'function', 'فيه ops/integrity-audit.js');
if (IA) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE operations (code TEXT PRIMARY KEY)');
  db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY)');
  db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY)');
  db.exec('CREATE TABLE bol_payments (id INTEGER PRIMARY KEY, op_code TEXT, client TEXT)');
  db.exec('CREATE TABLE trip_notes (id INTEGER PRIMARY KEY, op_code TEXT REFERENCES operations(code))');
  db.prepare('INSERT INTO operations VALUES(?)').run('OP1');
  db.prepare('INSERT INTO parties VALUES(?)').run('CL1');
  db.prepare('INSERT INTO bol_payments VALUES(1,?,?)').run('OP1', 'CL1');   // سليم
  db.prepare('INSERT INTO bol_payments VALUES(2,?,?)').run('OP9', 'CL9');   // يتيم
  db.prepare('INSERT INTO trip_notes VALUES(1,?)').run('OP1');

  const r = IA.audit({ db });
  const opCol = r.rows.find((x) => x.table === 'bol_payments' && x.column === 'op_code');
  const clCol = r.rows.find((x) => x.table === 'bol_payments' && x.column === 'client');
  const notesCol = r.rows.find((x) => x.table === 'trip_notes' && x.column === 'op_code');
  ok(!!opCol && opCol.orphans === 1, 'بيعرف الصف اليتيم في op_code', JSON.stringify(opCol));
  ok(!!clCol && clCol.orphans === 1, 'بيعرف الصف اليتيم في client', JSON.stringify(clCol));
  ok(!!notesCol && notesCol.has_fk === true, 'بيعرف إن فيه قيد FOREIGN KEY', JSON.stringify(notesCol));
  ok(r.orphans_total === 2, 'إجمالي اليتامى ٢', String(r.orphans_total));
  ok(r.unprotected.some((x) => x.table === 'bol_payments'), 'bol_payments في قايمة بلا قيد');
  ok(!r.unprotected.some((x) => x.table === 'trip_notes'), 'trip_notes محمي بالقيد فمش في القايمة');
}

// ---------- ٢) الترحيلات ----------
let MA = null;
try { MA = require(path.join(ROOT, 'ops', 'migrations-audit')); } catch (e) { MA = null; }
ok(!!MA && typeof MA.scan === 'function', 'فيه ops/migrations-audit.js');
if (MA) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  fs.writeFileSync(path.join(dir, 'guarded.js'), [
    "const has = db.prepare(\"SELECT 1 FROM pragma_table_info('t1') WHERE name='x'\").get();",
    "if (!has) db.exec('ALTER TABLE t1 ADD COLUMN x TEXT');",
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'loose.js'), "db.exec('ALTER TABLE t2 ADD COLUMN y TEXT');");
  fs.writeFileSync(path.join(dir, 'setbased.js'), [
    "const cols = new Set(db.prepare('PRAGMA table_info(t3)').all().map(r => r.name));",
    "for (const c of ['a','b']) if (!cols.has(c)) db.exec('ALTER TABLE t3 ADD COLUMN ' + c + ' TEXT');",
  ].join('\n'));
  const r = MA.scan({ root: dir });
  ok(r.alters === 3, 'لقى التلات ALTER', String(r.alters));
  ok(r.unsafe.length === 1 && r.unsafe[0].file === 'loose.js', 'الـALTER بلا حماية هو الوحيد الخطر', JSON.stringify(r.unsafe));
  ok(r.safe.some((x) => x.file === 'guarded.js'), 'المحمي بـpragma_table_info اتقبل');
  ok(r.safe.some((x) => x.file === 'setbased.js'), 'نمط Set المبني من PRAGMA اتقبل');
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------- ٣) سكربت الإثبات ----------
const sh = path.join(ROOT, 'ops', 'prove-ops-items.sh');
ok(fs.existsSync(sh), 'فيه ops/prove-ops-items.sh');
const src = fs.existsSync(sh) ? fs.readFileSync(sh, 'utf8') : '';
for (const code of ['TG-08', 'INFRA-GIT-TESTTREE', 'INFRA-MAIN-DIVERGED', 'INFRA-QA-LEFTOVER', 'INFRA-SWEEP-20']) {
  ok(src.indexOf(code) >= 0, 'السكربت بيغطي ' + code);
}
ok(/فاشل: \$BAD من/.test(src), 'بيطبع جدول نتيجة في الآخر');
ok(!/\brm -rf\b|\bsqlite3 .*DELETE|\bsqlite3 .*UPDATE/.test(src), 'السكربت قراءة بس');

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
