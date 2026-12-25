-- ============================================================================
-- 2026-12-24 (محدّث ٢٥ ديسمبر) — الافتراضي الجديد لنسب التقسيم: ٣٪ إداري · ٥٪ عمولة · ٢٪ وكيل
-- قرار محمد ٢٣ ديسمبر (عمولة الوكيل ٢٪) + ٢٥ ديسمبر ٢٠٢٦ (رسالة 250146681):
-- ملاحظة ٢٥ ديسمبر ٢٠٢٦: الـ٢٪ اتأكدت نهائيًا (تليجرام 251255480) بعد وقفة على ٣٪ ضد ٢٪ — القيمة هنا مقصودة.
-- التنفيذ مؤجل: الفرع بيدخل النشرة اللي بعد 269، مش النشرة الحالية. مفيش تشغيل على برود قبل أمر الرفعة.
--   الإداري ٣٪ **فوق سعر العميل** بدل ١٢٪ اللي كانت بتتخصم من السعر، والوكيل ٢٪ من نصيب ديزل.
--
-- ⚠️ ده رقم فلوس على بيانات حقيقية:
--   • على برود ما يتشغّلش غير بعد صف في «الأوامر» و«موافق» من محمد (قاعدة A174).
--   • ⚠️ الترتيب ملزم: 20261225-snapshot-trip-rates.sql **قبله**. لو اتعكس، النقلات القديمة
--     هتتثبت على الأرقام الجديدة بدل اللي كانت بتتحسبلها.
--
-- شرطي: بيغيّر بس لو المخزّن هو الافتراضي القديم بالحرف (١٢٪ إداري / ٥٪ عمولة / ٣٪ وكيل).
-- أي قيمة عدّلها حد بإيده ما بتتلمسش. التشغيل التاني = صفر صفوف (idempotent).
-- ============================================================================

UPDATE settings
   SET v = json_set(v,
         '$.sales_layer.cases.single.admin_pct', 0.03,
         '$.sales_layer.cases.single.agent_pct', 0.02)
 WHERE k = 'pricing'
   AND json_extract(v, '$.sales_layer.cases.single.admin_pct') = 0.12
   AND json_extract(v, '$.sales_layer.cases.single.comm_pct') = 0.05
   AND json_extract(v, '$.sales_layer.cases.single.agent_pct') = 0.03;

UPDATE settings
   SET v = json_set(v,
         '$.sales_layer.cases.consolidated.admin_pct', 0.03,
         '$.sales_layer.cases.consolidated.agent_pct', 0.02)
 WHERE k = 'pricing'
   AND json_extract(v, '$.sales_layer.cases.consolidated.admin_pct') = 0.12
   AND json_extract(v, '$.sales_layer.cases.consolidated.comm_pct') = 0.05
   AND json_extract(v, '$.sales_layer.cases.consolidated.agent_pct') = 0.03;

-- القيمة القديمة على مستوى الطبقة (admin_pct = 0.12) بتغلب افتراضي «النقلة الفردية» في pricelayer
-- (fallback قديم). لازم تتحدّث هي كمان، وإلا الإداري هيفضل ١٢٪ على برود.
UPDATE settings
   SET v = json_set(v, '$.sales_layer.admin_pct', 0.03)
 WHERE k = 'pricing'
   AND json_extract(v, '$.sales_layer.admin_pct') = 0.12;
