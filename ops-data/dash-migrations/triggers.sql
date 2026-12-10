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
