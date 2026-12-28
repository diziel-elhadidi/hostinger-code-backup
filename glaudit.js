'use strict';
// ============================================================================
// glaudit.js — تدقيق الدفتر (gl_entries / gl_lines) — أمر محمد ٢٨ ديسمبر ٢٠٢٦ (عبر main)
// ----------------------------------------------------------------------------
// القاعدة:
//  ١) التريجرات **تسجّل مش تمنع**: أي كتابة على الدفتر (إضافة/تعديل/حذف) بتتسجل
//     في `gl_audit_log` بالوقت والصف قبل/بعد — والكتابة نفسها بتعدّي زي ما هي.
//  ٢) **الدفتر مبيتلمسش بالتصحيح**: التريجر سجل بس، مابيعدّلش ولا بيوقف.
// مين عمل الكتابة: التريجر مابيعرفش المستخدم، فبنسجّل اللي على الصف نفسه
// (created_by/posted_by/approved_by) + الاتجاه (app/system) — والسجل بيفضل صامد
// حتى لو الكتابة جت من مسار مش متوقع.
// ============================================================================
const D = require('./db');

const TS = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
function ensure(db) {
  db = db || D.db;
  db.exec(`CREATE TABLE IF NOT EXISTS gl_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    tbl TEXT NOT NULL,
    op TEXT NOT NULL,
    row_id INTEGER,
    entry_id INTEGER,
    actor TEXT,
    before_json TEXT,
    after_json TEXT
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS gl_audit_log_row ON gl_audit_log(tbl, row_id)');
  db.exec('CREATE INDEX IF NOT EXISTS gl_audit_log_entry ON gl_audit_log(entry_id)');
  // gl_entries: السجل بياخد من/إلى الصف نفسه + مين أنشأ/اعتمد
  const entActor = (p) => `COALESCE(${p}.approved_by, ${p}.posted_by, ${p}.created_by)`;
  const mk = (tbl, idExpr, entryIdExpr, actorExpr) => {
    db.exec(`CREATE TRIGGER IF NOT EXISTS gl_audit_${tbl}_i AFTER INSERT ON ${tbl} BEGIN
      INSERT INTO gl_audit_log(at,tbl,op,row_id,entry_id,actor,before_json,after_json)
      VALUES(${TS},'${tbl}','insert',${idExpr('NEW')},${entryIdExpr('NEW')},${actorExpr('NEW')},NULL,json_object(${cols(tbl, 'NEW')}));
    END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS gl_audit_${tbl}_u AFTER UPDATE ON ${tbl} BEGIN
      INSERT INTO gl_audit_log(at,tbl,op,row_id,entry_id,actor,before_json,after_json)
      VALUES(${TS},'${tbl}','update',${idExpr('NEW')},${entryIdExpr('NEW')},${actorExpr('NEW')},json_object(${cols(tbl, 'OLD')}),json_object(${cols(tbl, 'NEW')}));
    END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS gl_audit_${tbl}_d AFTER DELETE ON ${tbl} BEGIN
      INSERT INTO gl_audit_log(at,tbl,op,row_id,entry_id,actor,before_json,after_json)
      VALUES(${TS},'${tbl}','delete',${idExpr('OLD')},${entryIdExpr('OLD')},${actorExpr('OLD')},json_object(${cols(tbl, 'OLD')}),NULL);
    END`);
  };
  mk('gl_entries', (p) => `${p}.id`, (p) => `${p}.id`, entActor);
  mk('gl_lines', (p) => `${p}.id`, (p) => `${p}.entry_id`, (p) => 'NULL');
  return true;
}

// أعمدة الجدول وقت التنفيذ — التريجر بيسجّل الصف كامل من غير ما نفترض شكل ثابت
function cols(tbl, p) {
  const list = COL_CACHE[tbl] || (COL_CACHE[tbl] = D.db.prepare('PRAGMA table_info("' + tbl + '")').all().map((r) => r.name));
  return list.map((c) => `'${c}', ${p}.${c}`).join(', ');
}
const COL_CACHE = {};

module.exports = { ensure, cols };
try { ensure(); } catch (e) { console.error('glaudit ensure: ' + (e && e.message)); }
