'use strict';
// docacl-migrate.js — هجرة عارض المستندات المحمي (مرحلة أ): الجدولين + trigger منع التعديل/الحذف.
// تيست بس. آمنة تتشغّل أكتر من مرة (IF NOT EXISTS).
//   DATA_DIR=…/test.diziel.app/ops-data DIZIEL_TEST=1 node docacl-migrate.js
const D = require('./db');

if (!/test/i.test(String(D.DATA_DIR || ''))) { console.error('STOP: مسار القاعدة ليس تيست — ' + D.DATA_DIR); process.exit(3); }
if (process.env.DIZIEL_TEST !== '1') { console.error('STOP: لازم DIZIEL_TEST=1'); process.exit(3); }

const SQL = `
CREATE TABLE IF NOT EXISTS document_access_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 operation_id INTEGER NOT NULL,
 attachment_id INTEGER NOT NULL REFERENCES attachments(id),
 doc_kind TEXT NOT NULL,
 requester_id INTEGER NOT NULL,
 requester_role TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason))>0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked')),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 decided_by INTEGER, decided_at TEXT, decision_note TEXT,
 expires_at TEXT,
 revoked_by INTEGER, revoked_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_dar_open ON document_access_requests(requester_id, attachment_id) WHERE status IN ('pending','approved');
CREATE INDEX IF NOT EXISTS ix_dar_status ON document_access_requests(status, expires_at);

CREATE TABLE IF NOT EXISTS document_access_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 request_id INTEGER,
 user_id INTEGER NOT NULL,
 role TEXT NOT NULL,
 attachment_id INTEGER,
 owner_ref TEXT,
 action TEXT NOT NULL CHECK(action IN ('requested','approved','rejected','viewed','denied','expired','revoked','uploaded','corrupt','too_large','trip_closed')),
 platform TEXT,
 ip TEXT,
 ts TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TRIGGER IF NOT EXISTS dal_no_update BEFORE UPDATE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TRIGGER IF NOT EXISTS dal_no_delete BEFORE DELETE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END;
`;

D.db.exec(SQL);

const tables = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'document_access_%' ORDER BY name").all().map(r => r.name);
const trigs = D.db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'dal_%' ORDER BY name").all().map(r => r.name);
const reqCols = D.db.prepare('PRAGMA table_info(document_access_requests)').all().length;
const logCols = D.db.prepare('PRAGMA table_info(document_access_log)').all().length;
const idx = D.db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='document_access_requests'").all().map(r => r.name);
console.log('tables: ' + tables.join(', ') + ' (أعمدة: requests=' + reqCols + ' · log=' + logCols + ')');
console.log('triggers: ' + trigs.join(', '));
console.log('indexes: ' + idx.join(', '));
const n1 = D.db.prepare('SELECT count(*) n FROM document_access_requests').get().n;
const n2 = D.db.prepare('SELECT count(*) n FROM document_access_log').get().n;
console.log('rows now: requests=' + n1 + ' log=' + n2);
