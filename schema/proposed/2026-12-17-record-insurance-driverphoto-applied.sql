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

-- صف ١: الجدول هيتعمل (تغيير سكيما ⇒ أثر) — قبل الـCREATE عشان يتسجل بس لو الجدول مش موجود
INSERT INTO action_log (at, username, role, surface, action, entity, entity_id, before_json, after_json, detail, ok)
SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'schema', 'system', 'db', 'schema.create_table', 'sqlite_master', 'schema_migrations',
       '{"exists":false}', '{"exists":true}', 'schema/proposed/2026-12-17-record-insurance-driverphoto-applied.sql', 1
WHERE NOT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations');   -- قبل CREATE: صف لكل إنشاء فعلي (حتى بعد رجوع)

CREATE TABLE IF NOT EXISTS schema_migrations (
  name        TEXT PRIMARY KEY,          -- اسم ملف الترحيل من غير .sql
  file_md5    TEXT,                      -- md5 الملف في الريبو
  applied_at  TEXT NOT NULL,             -- وقت التطبيق الفعلي (UTC) لو معروف، وإلا وقت التسجيل
  status      TEXT NOT NULL CHECK (status IN ('applied', 'already-applied')),
  applied_by  TEXT,
  note        TEXT
);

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

-- صف ٤ (مشروط — قرار محمد 17-12: «امشي على الحية»): ترحيل auth_tokens بيتسجل already-applied
--        بس لو العمودين موجودين فعلًا في القاعدة اللي بيتشغّل عليها. لو مش موجودين: مفيش صف، والترحيل يتشغّل عادي بعدين.
INSERT OR IGNORE INTO schema_migrations (name, file_md5, applied_at, status, applied_by, note)
SELECT '2026-12-16-auth_tokens-columns', '7d54e8d2d69954f91c316fa9208cccbd', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
       'already-applied', 'غير معروف', 'العمودين لقيناهم موجودين وقت التسجيل (الكود القديم بيضيفهم بـALTER وقت التشغيل)'
WHERE (SELECT count(*) FROM pragma_table_info('auth_tokens') WHERE name IN ('replaced_by', 'last_used')) = 2;
INSERT INTO action_log (at, username, role, surface, action, entity, entity_id, before_json, after_json, detail, ok)
SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'schema', 'system', 'db', 'schema.migration.record', 'schema_migrations',
       '2026-12-16-auth_tokens-columns', '{"auth_tokens":[]}', '{"auth_tokens":["replaced_by TEXT","last_used TEXT"]}',
       'تسجيل متأخر: العمودين موجودين — already-applied', 1
WHERE EXISTS (SELECT 1 FROM schema_migrations WHERE name = '2026-12-16-auth_tokens-columns')
  AND NOT EXISTS (SELECT 1 FROM action_log WHERE action = 'schema.migration.record' AND entity_id = '2026-12-16-auth_tokens-columns');

COMMIT;

-- التحقق بعد التشغيل:
-- SELECT name, status, applied_at FROM schema_migrations;                       -- صف (أو صفين لو auth_tokens موجود)
-- SELECT id, at, action, entity_id FROM action_log WHERE action LIKE 'schema.%'; -- صفين (+ صف تالت لو auth_tokens اتسجل)
-- الرجوع: schema/proposed/2026-12-17-record-insurance-driverphoto-ROLLBACK.sql — والشروط كلها في schema/proposed/README.md
