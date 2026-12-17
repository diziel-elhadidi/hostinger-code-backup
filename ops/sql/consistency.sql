-- 2026-12-17: شاشة فحص الاتساق — الجداول اللي الشاشة بتقرا منها
CREATE TABLE IF NOT EXISTS consistency_findings(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,tab TEXT,row_ref TEXT,item_no TEXT,problem TEXT,evidence TEXT,verdict TEXT,fix TEXT,unverified TEXT,status TEXT DEFAULT 'مفتوح',updated_at TEXT);
CREATE INDEX IF NOT EXISTS cf_kind ON consistency_findings(kind);
CREATE INDEX IF NOT EXISTS cf_status ON consistency_findings(status);
CREATE TABLE IF NOT EXISTS consistency_sync(id INTEGER PRIMARY KEY CHECK(id=1),last_ok_at TEXT,last_fail_at TEXT,last_error TEXT,rows INTEGER,source TEXT);
