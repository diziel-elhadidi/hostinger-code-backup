PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS dash_ctx (
  id INTEGER PRIMARY KEY CHECK (id=1),
  actor TEXT NOT NULL DEFAULT 'system'
);
INSERT OR IGNORE INTO dash_ctx (id, actor) VALUES (1, 'system');

CREATE TABLE IF NOT EXISTS dash_standards (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dash_items (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('شغال','مفتوح','موقوف على طرف خارجي','موقوف على قرار محمد','خلص')),
  owner TEXT NOT NULL CHECK (owner IN ('المالك','وكيل التطبيق','وكيل النشر والتشغيل','غرفة العمليات','وكيل التوثيق والمعايير','وكيل القانون والعقود','وكيل الأمن والجهات الخارجية')),
  evidence_url TEXT NOT NULL DEFAULT '',
  evidence_opened TEXT NOT NULL DEFAULT '',
  standard_code TEXT NOT NULL DEFAULT '',
  source_note TEXT NOT NULL DEFAULT '',
  needed TEXT NOT NULL DEFAULT '',
  due_date TEXT NOT NULL DEFAULT '',
  is_external INTEGER NOT NULL DEFAULT 0 CHECK (is_external IN (0,1)),
  last_update TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_evidence TEXT,
  legacy_no_review INTEGER NOT NULL DEFAULT 0 CHECK (legacy_no_review IN (0,1)),
  has_link INTEGER GENERATED ALWAYS AS (CASE WHEN evidence_url LIKE 'http%' THEN 1 ELSE 0 END) VIRTUAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (status <> 'خلص' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_evidence IS NOT NULL) OR legacy_no_review = 1)
);

CREATE INDEX IF NOT EXISTS idx_dash_items_status ON dash_items(status);
CREATE INDEX IF NOT EXISTS idx_dash_items_owner ON dash_items(owner);
CREATE INDEX IF NOT EXISTS idx_dash_items_ext ON dash_items(is_external);

CREATE TABLE IF NOT EXISTS dash_gaps (
  code TEXT PRIMARY KEY,
  gap TEXT NOT NULL,
  prover TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS dash_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  item_code TEXT,
  kind TEXT NOT NULL,
  field TEXT,
  from_value TEXT,
  to_value TEXT,
  actor TEXT NOT NULL DEFAULT 'system',
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_dash_events_item ON dash_events(item_code, at);

-- every change on dash_items writes an event row (no silent change, any code path)
CREATE TRIGGER IF NOT EXISTS dash_items_ev_ins AFTER INSERT ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  VALUES (strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'create', NULL, NULL, NEW.status,
          (SELECT actor FROM dash_ctx WHERE id=1), 'insert');
END;

CREATE TRIGGER IF NOT EXISTS dash_items_ev_upd AFTER UPDATE ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'status', 'status', OLD.status, NEW.status,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.status IS NOT OLD.status;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'owner', 'owner', OLD.owner, NEW.owner,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.owner IS NOT OLD.owner;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'evidence', 'evidence_url', OLD.evidence_url, NEW.evidence_url,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.evidence_url IS NOT OLD.evidence_url;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'review', 'reviewed_by', OLD.reviewed_by, NEW.reviewed_by,
         (SELECT actor FROM dash_ctx WHERE id=1), NEW.review_evidence
  WHERE NEW.reviewed_by IS NOT OLD.reviewed_by;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'legacy_cleared', 'legacy_no_review', '1', '0',
         (SELECT actor FROM dash_ctx WHERE id=1), 'status changed on legacy row'
  WHERE OLD.legacy_no_review = 1 AND NEW.legacy_no_review = 0;
END;

-- a legacy row that changes status loses its legacy flag; if it becomes 'خلص' without a review the CHECK rejects it
CREATE TRIGGER IF NOT EXISTS dash_items_legacy_off AFTER UPDATE OF status ON dash_items
WHEN OLD.legacy_no_review = 1 AND NEW.status IS NOT OLD.status
BEGIN
  UPDATE dash_items SET legacy_no_review = 0 WHERE code = NEW.code;
END;

CREATE TRIGGER IF NOT EXISTS dash_items_ev_del AFTER DELETE ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  VALUES (strftime('%Y-%m-%dT%H:%M:%SZ','now'), OLD.code, 'delete', NULL, OLD.status, NULL,
          (SELECT actor FROM dash_ctx WHERE id=1), 'row deleted');
END;
