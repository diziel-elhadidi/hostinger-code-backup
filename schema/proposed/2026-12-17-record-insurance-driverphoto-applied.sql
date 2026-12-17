.bail on
-- ============================================================================
-- ⛔ شروط التشغيل — إلزامية، مش ملاحظات. أي شرط مش متحقق = الملف يقف من غير ما يغيّر حاجة.
--
--   ش١  التشغيل بـ sqlite3 بس، والسطر الأول `.bail on` بيفرض -bail جوه الملف نفسه:
--         أول خطأ = وقوف، والمعاملة ما بتتثبتش. (تشغّله كمان بـ: sqlite3 -bail <app.db> < الملف)
--         من غير bail: sqlite3 بيكمّل بعد الخطأ والـCOMMIT بيثبّت نص التغيير — ممنوع.
--   ش٢  نسخة احتياطية قبله + integrity_check = ok عليها (خارج الملف — schema/proposed/README.md).
--   ش٣  فحص (١): أعمدة trucks التلاتة = 3                      ← حارس G1 جوه الملف
--   ش٤  جدول schema_migrations موجود (اتعمل على برود 17-12)   ← حارس G2 — الملف ما بينشئوش ولا بيغيّر شكله
--   ش٥  الجدول فيه الأعمدة اللي الملف بيكتب فيها             ← حارس G3
--   ش٦  مفيش صف للترحيل ده باسم تاني (تكرار منطقي)           ← حارس G4
--   ش٧  معاملة واحدة (BEGIN … COMMIT) + صف action_log لكل صف بيتضاف.
--
-- الحراس بيشتغلوا قبل أي كتابة: جدول TEMP بـCHECK بيفشل لو الشرط مش متحقق (الـTEMP مش بيتكتب في ملف القاعدة).
-- رسالة الوقوف بتقول الحارس بالاسم: «CHECK constraint failed: G1_…»
-- قرار محمد 2026-12-17.
-- ✅ اتنفّذ على برود 2026-12-17 04:54 القاهرة بنسخة md5 03929644720f527bce15702780ccd459 (commit 3fa5328):
--    النتيجة صفين، صف برود القديم ما اتغيرش، action_log #2788 (الجدول) · #2789 (التأمين) · #2793 (التوكنات)، integrity ok، مفيش rollback (قرار محمد).
--    النسخة دي = نفس السلوك بالظبط + سطرين بيطبعوا «موجود بالفعل» قبل الكتابة. تشغيلها تاني على برود: مبتغيّرش حاجة.
-- الرجوع: schema/proposed/2026-12-17-record-insurance-driverphoto-ROLLBACK.sql
--
-- اللي بيعمله: يضيف (لو مش موجود بالاسم) صف already-applied لـ:
--   2026-12-17-trucks-insurance-driverphoto  — دايمًا (الأعمدة موجودة، حارس G1)
--   2026-12-16-auth_tokens-columns           — بس لو replaced_by و last_used موجودين
-- وكل صف بيتضاف معاه صف schema.migration.record في action_log. صفوفنا معلّمة في note بـ [rec-20261217].
-- ============================================================================

CREATE TEMP TABLE IF NOT EXISTS _guard (
  g1 INTEGER CONSTRAINT "G1_trucks_insurance_driverphoto_columns_not_3"   CHECK (g1 IS NULL OR g1 = 1),
  g2 INTEGER CONSTRAINT "G2_schema_migrations_table_missing"              CHECK (g2 IS NULL OR g2 = 1),
  g3 INTEGER CONSTRAINT "G3_schema_migrations_columns_differ"             CHECK (g3 IS NULL OR g3 = 1),
  g4 INTEGER CONSTRAINT "G4_same_migration_recorded_under_another_name"   CHECK (g4 IS NULL OR g4 = 1));
DELETE FROM temp._guard;

-- G1 (ش٣): فحص (١) = 3
INSERT INTO temp._guard (g1) SELECT
  (SELECT count(*) FROM pragma_table_info('trucks') WHERE name IN ('insurance_doc_id','driver_photo_state','driver_photo_note')) = 3;

-- G2 (ش٤): الجدول موجود
INSERT INTO temp._guard (g2) SELECT
  EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations');

-- G3 (ش٥): الأعمدة اللي بنكتب فيها موجودة
INSERT INTO temp._guard (g3) SELECT
  (SELECT count(*) FROM pragma_table_info('schema_migrations') WHERE name IN ('name','file_md5','applied_at','status','applied_by','note')) = 6;

-- G4 (ش٦): مفيش صف لنفس الترحيل باسم مختلف
INSERT INTO temp._guard (g4) SELECT
  NOT EXISTS (SELECT 1 FROM schema_migrations
              WHERE (name LIKE '%insurance%driverphoto%' AND name <> '2026-12-17-trucks-insurance-driverphoto')
                 OR (name LIKE '%auth_tokens%'           AND name <> '2026-12-16-auth_tokens-columns'));

-- الحالة قبل الكتابة (بتتطبع): لو الصف موجود بالفعل الملف ما بيعملش حاجة ليه.
SELECT CASE WHEN EXISTS (SELECT 1 FROM schema_migrations WHERE name = '2026-12-17-trucks-insurance-driverphoto')
            THEN 'موجود بالفعل — مفيش تغيير: 2026-12-17-trucks-insurance-driverphoto'
            ELSE 'هيتسجل already-applied: 2026-12-17-trucks-insurance-driverphoto' END AS status;
SELECT CASE WHEN EXISTS (SELECT 1 FROM schema_migrations WHERE name = '2026-12-16-auth_tokens-columns')
            THEN 'موجود بالفعل — مفيش تغيير: 2026-12-16-auth_tokens-columns'
            WHEN (SELECT count(*) FROM pragma_table_info('auth_tokens') WHERE name IN ('replaced_by','last_used')) = 2
            THEN 'هيتسجل already-applied: 2026-12-16-auth_tokens-columns'
            ELSE 'مش هيتسجل (العمودين مش موجودين): 2026-12-16-auth_tokens-columns' END AS status;

BEGIN;

-- صف ١: ترحيل التأمين وصورة السواق — لو مش موجود بالاسم
INSERT INTO action_log (at, username, role, surface, action, entity, entity_id, before_json, after_json, detail, ok)
SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'schema', 'system', 'db', 'schema.migration.record', 'schema_migrations',
       '2026-12-17-trucks-insurance-driverphoto',
       '{"trucks":[]}', '{"trucks":["insurance_doc_id INTEGER","driver_photo_state TEXT","driver_photo_note TEXT"]}',
       'تسجيل متأخر: الأعمدة اتضافت بإيد 2026-12-17 00:50–01:12Z — already-applied', 1
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name = '2026-12-17-trucks-insurance-driverphoto');
INSERT INTO schema_migrations (name, file_md5, applied_at, status, applied_by, note)
SELECT '2026-12-17-trucks-insurance-driverphoto', '8fb5ac0a286875d869e0f4cb4bf1b0e9', '2026-12-17T00:50:00Z',
       'already-applied', 'غير معروف',
       '[rec-20261217] اتضاف بإيد في نافذة النشر 02:50–03:12 القاهرة، من غير صف ترحيل ولا action_log.'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name = '2026-12-17-trucks-insurance-driverphoto');

-- صف ٢: ترحيل auth_tokens — بس لو العمودين موجودين، ولو مش متسجل بالاسم
INSERT INTO action_log (at, username, role, surface, action, entity, entity_id, before_json, after_json, detail, ok)
SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'schema', 'system', 'db', 'schema.migration.record', 'schema_migrations',
       '2026-12-16-auth_tokens-columns', '{"auth_tokens":[]}', '{"auth_tokens":["replaced_by TEXT","last_used TEXT"]}',
       'تسجيل متأخر: العمودين موجودين — already-applied', 1
WHERE (SELECT count(*) FROM pragma_table_info('auth_tokens') WHERE name IN ('replaced_by','last_used')) = 2
  AND NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name = '2026-12-16-auth_tokens-columns');
INSERT INTO schema_migrations (name, file_md5, applied_at, status, applied_by, note)
SELECT '2026-12-16-auth_tokens-columns', '7d54e8d2d69954f91c316fa9208cccbd', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
       'already-applied', 'غير معروف',
       '[rec-20261217] العمودين لقيناهم موجودين وقت التسجيل (الكود القديم بيضيفهم بـALTER وقت التشغيل). الوقت = وقت التسجيل.'
WHERE (SELECT count(*) FROM pragma_table_info('auth_tokens') WHERE name IN ('replaced_by','last_used')) = 2
  AND NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name = '2026-12-16-auth_tokens-columns');

COMMIT;
DROP TABLE IF EXISTS temp._guard;

-- التحقق بعد التشغيل:
-- SELECT name, status, applied_at FROM schema_migrations ORDER BY name;
-- SELECT id, at, action, entity_id FROM action_log WHERE action = 'schema.migration.record' ORDER BY id;
