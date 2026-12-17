-- ============================================================================
-- رجوع عن: schema/proposed/2026-12-17-record-insurance-driverphoto-applied.sql
-- مكتوب ومتجرّب على نسخة بس. التشغيل على برود: محمد، في نافذته.
--
-- ⚠️ action_log append-only (تريجرات action_log_no_upd / action_log_no_del في actionlog.js).
--    فالرجوع **ما بيمسحش** صفوف action_log ولا بيشيل التريجرات — ده هيبقى إضعاف لسجل التدقيق.
--    بدل كده بيسيب صف تعويضي schema.rollback، والصفوف القديمة بتفضل شاهد على اللي حصل.
--    الشكل بعد الرجوع = الشكل قبل التشغيل بالظبط (اتجرّب: نفس البصمة).
-- ============================================================================
BEGIN;
INSERT INTO action_log (at, username, role, surface, action, entity, entity_id, before_json, after_json, detail, ok)
SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'schema', 'system', 'db', 'schema.rollback', 'sqlite_master', 'schema_migrations',
       '{"exists":true}', '{"exists":false}',
       'رجوع عن schema/proposed/2026-12-17-record-insurance-driverphoto-applied.sql', 1
WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations');
DROP TABLE IF EXISTS schema_migrations;
COMMIT;
-- التشغيل مرتين آمن (المرة التانية مبتعملش حاجة). الصفوف اللي كانت في الجدول متسجلة في صفوف action_log بتاعة التسجيل.
-- التحقق: SELECT count(*) FROM sqlite_master WHERE name='schema_migrations';  -- 0
