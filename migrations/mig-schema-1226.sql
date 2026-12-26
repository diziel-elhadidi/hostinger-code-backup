-- 2026-12-26: مخطط الإصدار — 6 جداول + 4 indexes + 8 أعمدة (بدون أي داتا)
CREATE TABLE IF NOT EXISTS payment_receipts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_no TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL,
  client_name TEXT,
  amount REAL NOT NULL DEFAULT 0,
  method TEXT NOT NULL,
  reference TEXT,
  received_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_by TEXT,
  created_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  reject_reason TEXT,
  void_reason TEXT,
  void_by TEXT,
  void_at TEXT,
  note TEXT,
  attachment_doc_id TEXT,
  ledger_code TEXT,
  operation TEXT,
  is_test INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS payment_receipts_client ON payment_receipts(client_id, received_at);
CREATE INDEX IF NOT EXISTS payment_receipts_status ON payment_receipts(status);
CREATE TABLE IF NOT EXISTS payment_receipt_counters(year TEXT PRIMARY KEY, seq INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS share_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT UNIQUE NOT NULL,
  operation TEXT NOT NULL,
  created_by TEXT, created_at TEXT,
  expires_at TEXT, revoked_at TEXT, revoked_by TEXT,
  views INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS ix_share_links_op ON share_links(operation, id);
CREATE TABLE IF NOT EXISTS client_employees (id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, national_id TEXT, status TEXT NOT NULL DEFAULT 'نشط', perms TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);
CREATE INDEX IF NOT EXISTS ix_client_employees_client ON client_employees(client);

ALTER TABLE operations ADD COLUMN dwell_system TEXT;
ALTER TABLE operations ADD COLUMN dwell_fee_review TEXT;
ALTER TABLE operations ADD COLUMN dwell_fee_approved_egp REAL;
ALTER TABLE operations ADD COLUMN dwell_fee_approved_by TEXT;
ALTER TABLE operations ADD COLUMN dwell_fee_approved_at TEXT;
ALTER TABLE supplier_change_requests ADD COLUMN decision_note TEXT;
ALTER TABLE trucks ADD COLUMN trailer_plate TEXT;
ALTER TABLE trucks ADD COLUMN trailer_exp TEXT;

-- ٢٦ ديسمبر ٢٠٢٦ (أمر main بعد مراجعة كلود — البند ٤): الجدولان اللي licgate بيعملهم وقت التشغيل
-- (docs_gate_approved في cacheEnsure · license_alert_log في ensureTable) بيدخلوا الترحيل،
-- عشان القالب والبرود يبقوا بنفس السكيما قبل أي إقلاع. الـCREATE TABLE IF NOT EXISTS في licgate بيفضل زي ما هو (no-op).
CREATE TABLE IF NOT EXISTS docs_gate_approved (entity TEXT NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL, at TEXT, PRIMARY KEY (entity, code, kind));
CREATE TABLE IF NOT EXISTS license_alert_log (
    day TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, field TEXT, days INTEGER, exp TEXT, level TEXT, at TEXT NOT NULL,
    PRIMARY KEY (day, kind, code, field));
