-- ============================================================================
-- 2026-12-24 — عمولة الوكيل: القيمة المخزّنة في الإعدادات تتحوّل من ٣٪ لـ٢٪
-- قرار محمد ٢٣ ديسمبر ٢٠٢٦ ٩:٤٢ص (عبر Main): «النسبة الافتراضية ٢٪».
--
-- ⚠️ ده رقم فلوس على بيانات بيئة حقيقية:
--   • على برود ما تتشغّلش غير بعد صف في «الأوامر» و«موافق» من محمد (قاعدة A174).
--   • على التيست بتتنفّذ مع النشر العادي (ops-tools/deploy-test.sh بيشغّل migrations/*.sql).
--
-- شرطية بالتصميم: بتغيّر بس لو الأرقام المخزّنة هي الافتراضي القديم بالحرف (١٢٪ إداري / ٥٪ عمولة / ٣٪ وكيل).
-- أي قيمة عدّلها حد بإيده من الشاشة أو من API ما بتتلمسش. التشغيل التاني = صفر صفوف (idempotent).
-- ============================================================================

UPDATE settings
   SET v = json_set(v, '$.sales_layer.cases.single.agent_pct', 0.02)
 WHERE k = 'pricing'
   AND json_extract(v, '$.sales_layer.cases.single.admin_pct') = 0.12
   AND json_extract(v, '$.sales_layer.cases.single.comm_pct') = 0.05
   AND json_extract(v, '$.sales_layer.cases.single.agent_pct') = 0.03;

UPDATE settings
   SET v = json_set(v, '$.sales_layer.cases.consolidated.agent_pct', 0.02)
 WHERE k = 'pricing'
   AND json_extract(v, '$.sales_layer.cases.consolidated.admin_pct') = 0.12
   AND json_extract(v, '$.sales_layer.cases.consolidated.comm_pct') = 0.05
   AND json_extract(v, '$.sales_layer.cases.consolidated.agent_pct') = 0.03;
