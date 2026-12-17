.bail on
-- ============================================================================
-- رجوع عن: schema/proposed/2026-12-17-record-insurance-driverphoto-applied.sql
-- ⛔ شروط التشغيل: sqlite3 بس، و`.bail on` في أول سطر إلزامي (أول خطأ = وقوف من غير تثبيت). نسخة احتياطية قبله.
--
-- اللي بيعمله: يشيل **الصفوف اللي ملف التسجيل ضافها بس** (note بيبدأ بـ [rec-20261217]).
--   - ما بيمسحش جدول schema_migrations — الجدول اتعمل على برود من غير الملف ده ومش بتاعه.
--   - ما بيلمسش الصف اللي كان موجود قبله (اتعمل بإيد على برود 17-12).
--   - ما بيمسحش من action_log (append-only بالتصميم): بيسيب صف schema.rollback تعويضي لكل صف اتشال.
-- آمن يتشغّل مرتين (المرة التانية مبتلاقيش صفوف معلّمة، ومبتكتبش حاجة).
-- ============================================================================
CREATE TEMP TABLE IF NOT EXISTS _rguard (g2 INTEGER CONSTRAINT "G2_schema_migrations_table_missing" CHECK (g2 = 1));
DELETE FROM temp._rguard;
INSERT INTO temp._rguard (g2) SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations');

BEGIN;
INSERT INTO action_log (at, username, role, surface, action, entity, entity_id, before_json, after_json, detail, ok)
SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'schema', 'system', 'db', 'schema.rollback', 'schema_migrations', name,
       json_object('name', name, 'status', status, 'applied_at', applied_at), '{"row":null}',
       'رجوع عن schema/proposed/2026-12-17-record-insurance-driverphoto-applied.sql', 1
FROM schema_migrations WHERE note LIKE '[rec-20261217]%';
DELETE FROM schema_migrations WHERE note LIKE '[rec-20261217]%';
COMMIT;
DROP TABLE IF EXISTS temp._rguard;
-- التحقق: SELECT count(*) FROM schema_migrations WHERE note LIKE '[rec-20261217]%';  -- 0
