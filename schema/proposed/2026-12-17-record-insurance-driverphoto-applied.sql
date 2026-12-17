-- ============================================================================
-- مقترح — مش ترحيل، ومش بيتشغّل تلقائي. مكانه schema/proposed/ عشان أي كيت ما يلقطهوش.
-- القرار والنافذة: محمد بس. مكتوب، ما اتشغّلش على أي بيئة.
--
-- الغرض: تسجيل إن ترحيل 2026-12-17-trucks-insurance-driverphoto متطبّق بالفعل على برود
--        (اتعمل بإيد ٠٢:٥٠–٠٣:١٢ القاهرة) عشان ما يتشغّلش تاني ويقف بـ duplicate column.
--
-- ⚠️ مفيش جدول ترحيلات في الكود ولا في لقطة برود (schema/prod-schema-20261216.sql):
--    الموجود schema_version (صف واحد) بس. فالملف ده بيعمل الجدول كمان —
--    وده نفسه تغيير سكيما على برود، فبيسيب صف ليه في action_log (القاعدة الجديدة).
--    لو اتوافق عليه: schema_migrations يتضاف للقطة برود بعد التشغيل، مش قبله.
--
-- قبل التشغيل: نسخة احتياطية، وتشغيل schema/checks/2026-12-17-trucks-insurance-driverphoto.sql
--              لازم يرجّع 3 (لو أقل: وقّف، الملف ده مش للحالة دي).
-- بعد التشغيل: الاستعلامين اللي في الآخر.
-- ============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  name        TEXT PRIMARY KEY,          -- اسم ملف الترحيل من غير .sql
  file_md5    TEXT,                      -- md5 الملف في الريبو
  applied_at  TEXT NOT NULL,             -- وقت التطبيق الفعلي (UTC) لو معروف، وإلا وقت التسجيل
  status      TEXT NOT NULL CHECK (status IN ('applied', 'already-applied')),
  applied_by  TEXT,
  note        TEXT
);

-- صف ١: الجدول نفسه اتعمل (تغيير سكيما ⇒ أثر)
INSERT INTO action_log (at, username, role, surface, action, entity, entity_id, before_json, after_json, detail, ok)
SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'schema', 'system', 'db', 'schema.create_table', 'sqlite_master', 'schema_migrations',
       '{"exists":false}', '{"exists":true}', 'schema/proposed/2026-12-17-record-insurance-driverphoto-applied.sql', 1
WHERE NOT EXISTS (SELECT 1 FROM action_log WHERE action = 'schema.create_table' AND entity_id = 'schema_migrations');

-- صف ٢: الترحيل متسجّل already-applied
INSERT OR IGNORE INTO schema_migrations (name, file_md5, applied_at, status, applied_by, note)
VALUES ('2026-12-17-trucks-insurance-driverphoto', '8fb5ac0a286875d869e0f4cb4bf1b0e9',
        '2026-12-17T00:50:00Z', 'already-applied', 'غير معروف',
        'اتضاف بإيد في نافذة النشر 02:50–03:12 القاهرة (00:50–01:12Z)، من غير صف ترحيل ولا action_log. الوقت بداية النافذة.');

-- صف ٣: أثر متأخر للتغيير اليدوي نفسه (الأعمدة التلاتة)
INSERT INTO action_log (at, username, role, surface, action, entity, entity_id, before_json, after_json, detail, ok)
SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'schema', 'system', 'db', 'schema.migration.record', 'schema_migrations',
       '2026-12-17-trucks-insurance-driverphoto',
       '{"trucks":[]}', '{"trucks":["insurance_doc_id INTEGER","driver_photo_state TEXT","driver_photo_note TEXT"]}',
       'تسجيل متأخر: الأعمدة اتضافت بإيد 2026-12-17 00:50–01:12Z من غير أثر — already-applied', 1
WHERE NOT EXISTS (SELECT 1 FROM action_log WHERE action = 'schema.migration.record' AND entity_id = '2026-12-17-trucks-insurance-driverphoto');

COMMIT;

-- التحقق بعد التشغيل:
-- SELECT name, status, applied_at FROM schema_migrations;                       -- صف واحد already-applied
-- SELECT id, at, action, entity_id FROM action_log WHERE action LIKE 'schema.%'; -- صفين
