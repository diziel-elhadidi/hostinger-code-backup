-- ============================================================================
-- 2026-12-24 (محدّث ٢٥ ديسمبر ٢:١٧) — الافتراضي الجديد لنسب التقسيم:
--   إداري ٣٪ **فوق سعر العميل** · عمولة ديزل **٢٠٪** · وكيل ٢٪ (من نصيب ديزل)
--
-- القرار الساري: ٢٥ ديسمبر ٢٠٢٦ الساعة ٢:١٧ — جدول ٣/٥/٢ (رسالة 250146681 الساعة ١:٣٢م) **ملغي**.
-- الـ٢٠٪ هي النسبة المعتمدة، وعمولة الوكيل ٢٪ بتتخصم من نصيب ديزل (قرار ٢٠ ديسمبر).
-- المثال المرجعي: ١٠٬٠٠٠ → العميل ١٠٬٣٠٠ · العربية ٨٬٠٠٠ · الوكيل ٢٠٠ · ديزل ١٬٨٠٠ + ٣٠٠ = ٢٬١٠٠.
--
-- التنفيذ مؤجل: الفرع بيدخل النشرة اللي بعد 269، مش النشرة الحالية. مفيش تشغيل على برود قبل أمر الرفعة.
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
         '$.sales_layer.cases.single.comm_pct', 0.20,
         '$.sales_layer.cases.single.agent_pct', 0.02)
 WHERE k = 'pricing'
   AND json_extract(v, '$.sales_layer.cases.single.admin_pct') = 0.12
   AND json_extract(v, '$.sales_layer.cases.single.comm_pct') = 0.05
   AND json_extract(v, '$.sales_layer.cases.single.agent_pct') = 0.03;

UPDATE settings
   SET v = json_set(v,
         '$.sales_layer.cases.consolidated.admin_pct', 0.03,
         '$.sales_layer.cases.consolidated.comm_pct', 0.20,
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

-- عمولة ديزل على مستوى الطبقة لو كانت متسجلة بالافتراضي القديم ٥٪ (مش بتتقرا في الحساب،
-- بس بتفضل مرجع للشاشات) — تتحدّث لنفس الرقم المعتمد.
UPDATE settings
   SET v = json_set(v, '$.sales_layer.comm_pct', 0.20)
 WHERE k = 'pricing'
   AND json_extract(v, '$.sales_layer.comm_pct') = 0.05;
