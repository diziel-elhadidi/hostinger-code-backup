'use strict';
// docacl-migrate2.js — ٢٢ ديسمبر ٢٠٢٦
//   CHECK على document_access_log كان بيسمح بـ٨ أنواع حركة بس، والكود بيسجّل كمان:
//     too_large  (PDF أكبر من حد الختم) · trip_closed (الإذن اتقفل لأن النقلة خلصت)
//   يعني السطرين كانوا بيفشلوا بصمت (logRow بتبلع الخطأ) — محاولات مش مسجلة خالص.
//   SQLite مش بتعدّل CHECK، فالطريقة إعادة بناء الجدول مع نسخ الصفوف (append-only محفوظ).
// آمنة تتشغّل أكتر من مرة. تشغيل مباشر على تيست بس:
//   DATA_DIR=…/test.diziel.app/ops-data DIZIEL_TEST=1 node docacl-migrate2.js
const D = require('./db');

const ACTIONS = ['requested', 'approved', 'rejected', 'viewed', 'denied', 'expired', 'revoked', 'uploaded', 'corrupt', 'too_large', 'trip_closed'];
const COLS = 'id,request_id,user_id,role,attachment_id,owner_ref,action,platform,ip,ts';
const DDL = `
-- schema-exempt: ميجريشن مقصود — جدول _v2 بيتعمل ويتنقل بالـRENAME جوه موديول الترقية، مش جزء من مخطط التثبيت الجديد
CREATE TABLE document_access_log_v2 (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 request_id INTEGER,
 user_id INTEGER NOT NULL,
 role TEXT NOT NULL,
 attachment_id INTEGER,
 owner_ref TEXT,
 action TEXT NOT NULL CHECK(action IN (${ACTIONS.map((a) => "'" + a + "'").join(',')})),
 platform TEXT,
 ip TEXT,
 ts TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function allowed(db) {
  const r = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='document_access_log'").get();
  const sql = String((r && r.sql) || '');
  return ACTIONS.every((a) => sql.indexOf("'" + a + "'") >= 0);
}

function apply(db) {
  if (allowed(db)) return { changed: false, reason: 'already' };
  const before = db.prepare('SELECT COUNT(*) n FROM document_access_log').get().n;
  db.exec('BEGIN');
  try {
    db.exec('DROP TRIGGER IF EXISTS dal_no_update');
    db.exec('DROP TRIGGER IF EXISTS dal_no_delete');
    db.exec(DDL);
    db.exec(`INSERT INTO document_access_log_v2 (${COLS}) SELECT ${COLS} FROM document_access_log`);
    db.exec('DROP TABLE document_access_log');
    db.exec('ALTER TABLE document_access_log_v2 RENAME TO document_access_log');
    db.exec("CREATE TRIGGER IF NOT EXISTS dal_no_update BEFORE UPDATE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END");
    db.exec("CREATE TRIGGER IF NOT EXISTS dal_no_delete BEFORE DELETE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END");
    db.exec('COMMIT');
  } catch (e) { try { db.exec('ROLLBACK'); } catch (x) { 
    console.error('[swallow-fixed] docacl-migrate2.js:48 — الكتابة فشلت:', x && x.message);
} throw e; }
  const after = db.prepare('SELECT COUNT(*) n FROM document_access_log').get().n;
  if (before !== after) throw new Error('صفوف ضاعت في الهجرة: ' + before + ' → ' + after);
  return { changed: true, rows: after };
}

module.exports = { apply, allowed, ACTIONS };

if (require.main === module) {
  if (!/test/i.test(String(D.DATA_DIR || ''))) { console.error('STOP: مسار القاعدة ليس تيست — ' + D.DATA_DIR); process.exit(3); }
  if (process.env.DIZIEL_TEST !== '1') { console.error('STOP: لازم DIZIEL_TEST=1'); process.exit(3); }
  const r = apply(D.db);
  console.log(r.changed ? 'migrated: document_access_log CHECK +' + ACTIONS.slice(-2).join(',') + ' (rows=' + r.rows + ')' : 'already ok');
}
