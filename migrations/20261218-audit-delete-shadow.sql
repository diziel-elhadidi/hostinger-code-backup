-- 2026-12-18 (بند: ثغرة التدقيق — main 05:16Z)
-- تفريغ أي جدول أعمال من غير صف تدقيق = ممنوع.
-- الطبقة دي trigger على مستوى SQLite: مستحيل يتخطاها أي كاتب، حتى اللي بيفتح القاعدة من برّه db.js.
-- آمنة للتكرار: كل الأوامر IF NOT EXISTS / DROP TRIGGER IF EXISTS.

CREATE TABLE IF NOT EXISTS audit_delete_shadow (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  tbl    TEXT    NOT NULL,
  rows   INTEGER NOT NULL,
  at     TEXT    NOT NULL,
  actor  TEXT,
  source TEXT
);

CREATE INDEX IF NOT EXISTS audit_delete_shadow_tbl_at ON audit_delete_shadow(tbl, at);

CREATE TABLE IF NOT EXISTS audit_delete_shadow_meta (
  k TEXT PRIMARY KEY,
  v TEXT
);

INSERT INTO audit_delete_shadow_meta(k, v) VALUES ('retention_days', '90')
  ON CONFLICT(k) DO UPDATE SET v = excluded.v;

-- صف واحد لكل صف محذوف: عدد صفوف الظل = عدد الصفوف المحذوفة بالحرف.
CREATE TRIGGER IF NOT EXISTS trg_del_operations AFTER DELETE ON "operations" FOR EACH ROW BEGIN
  INSERT INTO audit_delete_shadow(tbl, rows, at, actor, source)
  VALUES ('operations', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'trigger');
END;

CREATE TRIGGER IF NOT EXISTS trg_del_trucks AFTER DELETE ON "trucks" FOR EACH ROW BEGIN
  INSERT INTO audit_delete_shadow(tbl, rows, at, actor, source)
  VALUES ('trucks', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'trigger');
END;

CREATE TRIGGER IF NOT EXISTS trg_del_drivers AFTER DELETE ON "drivers" FOR EACH ROW BEGIN
  INSERT INTO audit_delete_shadow(tbl, rows, at, actor, source)
  VALUES ('drivers', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'trigger');
END;

CREATE TRIGGER IF NOT EXISTS trg_del_trailers AFTER DELETE ON "trailers" FOR EACH ROW BEGIN
  INSERT INTO audit_delete_shadow(tbl, rows, at, actor, source)
  VALUES ('trailers', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'trigger');
END;

CREATE TRIGGER IF NOT EXISTS trg_del_parties AFTER DELETE ON "parties" FOR EACH ROW BEGIN
  INSERT INTO audit_delete_shadow(tbl, rows, at, actor, source)
  VALUES ('parties', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'trigger');
END;

CREATE TRIGGER IF NOT EXISTS trg_del_users AFTER DELETE ON "users" FOR EACH ROW BEGIN
  INSERT INTO audit_delete_shadow(tbl, rows, at, actor, source)
  VALUES ('users', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'trigger');
END;

CREATE TRIGGER IF NOT EXISTS trg_del_offers AFTER DELETE ON "offers" FOR EACH ROW BEGIN
  INSERT INTO audit_delete_shadow(tbl, rows, at, actor, source)
  VALUES ('offers', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'trigger');
END;

CREATE TRIGGER IF NOT EXISTS trg_del_invoices AFTER DELETE ON "invoices" FOR EACH ROW BEGIN
  INSERT INTO audit_delete_shadow(tbl, rows, at, actor, source)
  VALUES ('invoices', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'trigger');
END;
