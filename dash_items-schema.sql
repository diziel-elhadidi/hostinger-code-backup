CREATE TABLE "dash_items" (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('شغال','مفتوح','موقوف على طرف خارجي','موقوف على قرار محمد','معتمد','خلص')),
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
  updated_at TEXT NOT NULL, "evidence_type" TEXT, "executor" TEXT NOT NULL DEFAULT '', "verification_method" TEXT, item_kind TEXT NOT NULL DEFAULT 'شغل' CHECK (item_kind IN ('شغل','مقترح')), evidence_state TEXT,
  CHECK (status <> 'خلص' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_evidence IS NOT NULL) OR legacy_no_review = 1)
);
CREATE INDEX idx_dash_items_status ON dash_items(status);
CREATE INDEX idx_dash_items_owner ON dash_items(owner);
CREATE INDEX idx_dash_items_ext ON dash_items(is_external);
CREATE TRIGGER dash_items_ev_ins AFTER INSERT ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  VALUES (strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'create', NULL, NULL, NEW.status,
          (SELECT actor FROM dash_ctx WHERE id=1), 'insert');
END;
CREATE TRIGGER dash_items_ev_upd AFTER UPDATE ON dash_items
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
CREATE TRIGGER dash_items_legacy_off AFTER UPDATE OF status ON dash_items
WHEN OLD.legacy_no_review = 1 AND NEW.status IS NOT OLD.status
BEGIN
  UPDATE dash_items SET legacy_no_review = 0 WHERE code = NEW.code;
END;
CREATE TRIGGER dash_items_ev_del AFTER DELETE ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  VALUES (strftime('%Y-%m-%dT%H:%M:%SZ','now'), OLD.code, 'delete', NULL, OLD.status, NULL,
          (SELECT actor FROM dash_ctx WHERE id=1), 'row deleted');
END;
CREATE TRIGGER dash_items_no_flip_approved
BEFORE UPDATE OF status ON dash_items
WHEN NEW.status='موقوف على قرار محمد' AND ifnull(OLD.status,'')<>'موقوف على قرار محمد'
 AND ifnull(NEW.source_note,'') LIKE '%معتمد%' AND ifnull(NEW.source_note,'') LIKE '%رسالة%'
BEGIN
  SELECT RAISE(ABORT,'البند معتمد برسالة — ميتحوّلش لموقوف على قرار محمد');
END;
