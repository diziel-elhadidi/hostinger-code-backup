'use strict';
// ============================================================================
// test/ops-db-rw-unguarded.test.js — OPS-DB-RW-UNGUARDED
//   العيب: db.js بيفتح قاعدة الأوبس (برود) لما DZ_OPS_EXTERNAL=1 — وكل استخداماته قراءة،
//   بس كان بيتفتح **read-write**: أي كتابة بالغلط على المقبض ده تروح لقاعدة برود.
//   الحل: readOnly + تسجيل سبب فشل الفتح بدل السكوت.
//   node test/ops-db-rw-unguarded.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');

// ١) حارس ثابت: الفتح بقى readOnly
ok('١) فتح قاعدة الأوبس readOnly', /new DatabaseSync\(OPS_DB, \{ readOnly: true \}\)/.test(src), 'مفيش readOnly');
ok('١) مفيش فتح read-write لقاعدة الأوبس', !/new DatabaseSync\(OPS_DB\)\s*;/.test(src), 'لسه بيتفتح RW');

// ٢) الميكانيكا نفسها: مقبض readOnly بيرفض الكتابة (وده اللي بيحمي برود)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-opsdb-'));
try {
  const dbf = path.join(dir, 'ops.db');
  const script = `
    const { DatabaseSync } = require('node:sqlite');
    const p = process.argv[2];
    const w = new DatabaseSync(p); w.exec('CREATE TABLE t (id INTEGER)'); w.close();
    const r = new DatabaseSync(p, { readOnly: true });
    let readOk = false, writeBlocked = false;
    try { r.prepare('SELECT count(*) c FROM t').get(); readOk = true; } catch (e) { readOk = false; }
    try { r.exec('INSERT INTO t (id) VALUES (1)'); } catch (e) { writeBlocked = true; }
    r.close();
    console.log(JSON.stringify({ readOk, writeBlocked }));
  `;
  const out = execFileSync(process.execPath, ['-e', script, 'node', dbf], { encoding: 'utf8' }).trim();
  const r = JSON.parse(out.split('\n').pop());
  ok('٢) القراءة شغالة على المقبض readOnly', r.readOk === true, out);
  ok('٢) الكتابة مرفوضة على المقبض readOnly', r.writeBlocked === true, out);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

// ٣) فشل الفتح بيتسجّل مش بيتبلع
ok('٣) فشل الفتح بيسجّل ملاحظة procsafe', /ops_db_open_failed/.test(src), 'مفيش تسجيل للفشل');

console.log('ops-db-rw-unguarded: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
