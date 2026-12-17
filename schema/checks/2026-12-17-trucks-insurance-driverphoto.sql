-- ============================================================================
-- فحص (قراءة بس): أعمدة trucks بتاعة التأمين وصورة وش السواق
-- الترحيل: schema/migrations/2026-12-17-trucks-insurance-driverphoto.sql
--
-- النتيجة المسجلة (محمد، 2026-12-17):
--   التيست: 3 من 3
--   برود  : 3 من 3 — اتضافوا بإيد في نافذة النشر ٠٢:٥٠–٠٣:١٢ القاهرة،
--           من غير صف ترحيل ولا أثر في action_log (مسجّل كمخالفة للقاعدة الجديدة).
--
-- التشغيل: sqlite3 -readonly <app.db> < schema/checks/2026-12-17-trucks-insurance-driverphoto.sql
-- ============================================================================

-- ١) العدد — المتوقع: 3
SELECT count(*) AS found
FROM pragma_table_info('trucks')
WHERE name IN ('insurance_doc_id', 'driver_photo_state', 'driver_photo_note');

-- ٢) الشكل بالحرف (النوع والترتيب) — المتوقع يطابق schema/prod-schema-20261216.sql (إصدار 2026-12-17.1):
--   72|license_drive_file_id|TEXT|0||0
--   73|insurance_doc_id|INTEGER|0||0
--   74|driver_photo_state|TEXT|0||0
--   75|driver_photo_note|TEXT|0||0
SELECT cid, name, type, "notnull", dflt_value, pk
FROM pragma_table_info('trucks')
WHERE cid >= 72
ORDER BY cid;
