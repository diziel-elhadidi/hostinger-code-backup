'use strict';
// ============================================================================
// UJ-DB-TRIG-01 — ٤ مشغلات حذف معطوبة على برود (نص بين تنصيص مزدوج = اسم عمود في SQLite).
//   trg_del_truck_agent_links · trg_del_driver_links · trg_del_truck_owner_links · trg_del_op_stage_events
//   السلوك المقيس: الحذف على الجداول دي بيرمي «no such column» قبل الإصلاح، وبينجح بعده والمشغل بيسجل.
//   بيشتغل على قاعدة مستقلة (نفس تعريفات برود) عشان مايتلوّثش دريل التطبيق.
//   node test/uj-db-trig-01.named.test.cjs
// ============================================================================
const fs = require('fs'), os = require('os'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const dq = require('../dqtrig');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };

const TABLES = [
  ['trg_del_truck_agent_links', 'truck_agent_links'],
  ['trg_del_driver_links', 'driver_links'],
  ['trg_del_truck_owner_links', 'truck_owner_links'],
  ['trg_del_op_stage_events', 'op_stage_events'],
];
const brokenSql = (name, tbl) =>
  'CREATE TRIGGER ' + name + ' AFTER DELETE ON ' + tbl + ' BEGIN ' +
  'INSERT INTO audit(entity,code,ip) VALUES ("' + tbl + '",OLD.id,"trigger"); END';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-trig-'));
const db = new DatabaseSync(path.join(dir, 'trig.db'));
try {
  db.exec('CREATE TABLE audit(id INTEGER PRIMARY KEY, at TEXT, "user" TEXT, action TEXT, entity TEXT, code INTEGER, detail INTEGER, ip TEXT)');
  for (const [name, tbl] of TABLES) {
    db.exec('CREATE TABLE ' + tbl + ' (id INTEGER PRIMARY KEY)');
    db.exec(brokenSql(name, tbl));
  }
  const found = dq.scan(db).map((b) => b.name).sort();
  ok(found.length === 4, '٤ مشغلات معطوبة اتكشفت على القاعدة', JSON.stringify(found));

  for (const [name, tbl] of TABLES) {
    db.exec('INSERT INTO ' + tbl + ' (id) VALUES (7)');
    let err = null;
    try { db.exec('DELETE FROM ' + tbl + ' WHERE id=7'); } catch (e) { err = String((e && e.message) || e); }
    ok(!!err && /no such column/i.test(err), 'الحذف على ' + tbl + ' مقفول قبل الإصلاح', err);
    const left = db.prepare('SELECT COUNT(*) c FROM ' + tbl).get();
    ok(left && left.c === 1, 'الصف لسه موجود على ' + tbl + ' (الحذف فشل فعلًا)', left && left.c);
  }

  const rep = dq.repair(db);
  ok(rep.fixed.length === 4 && rep.failed.length === 0, 'الإصلاح صلّح الـ٤ مشغلات', JSON.stringify(rep));
  ok(dq.scan(db).length === 0, 'مفيش مشغل معطوب بعد الإصلاح');

  for (const [name, tbl] of TABLES) {
    let err = null;
    try { db.exec('DELETE FROM ' + tbl + ' WHERE id=7'); } catch (e) { err = String((e && e.message) || e); }
    ok(!err, 'الحذف على ' + tbl + ' بينجح بعد الإصلاح', err);
    const gone = db.prepare('SELECT COUNT(*) c FROM ' + tbl).get();
    ok(gone && gone.c === 0, 'الصف اتحذف فعلًا من ' + tbl, gone && gone.c);
    const hit = db.prepare("SELECT COUNT(*) c FROM audit WHERE entity=?").get(tbl);
    ok(hit && hit.c === 1, 'المشغل على ' + tbl + ' سجّل سطر تدقيق واحد', hit && hit.c);
  }
  ok(dq.assertClean(db) === true, 'assertClean بيعدّي على القاعدة المصلحة');
} finally {
  try { db.close(); } catch (e) {}
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
}
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
