-- ============================================================================
-- 2026-12-25 — تثبيت نسب كل نقلة موجودة قبل تغيير الافتراضي
-- قرار محمد ٢٥ ديسمبر ٢٠٢٦ (رسالة 250128891): «تم» — قبل أي تغيير في الافتراضي،
-- كل نقلة قديمة تتثبّت عليها نسبتها الحالية (اللي كانت بتتحسبلها فعلًا)، وبعدها يتغيّر
-- الافتراضي. النقلات الجديدة تاخد الافتراضي الجديد.
--
-- ⚠️ الترتيب ملزم: الملف ده يتشغّل **قبل** 20261224-agent-comm-2pct.sql.
--    لو اتشغّل بعده، النقلات القديمة هتتثبت على ٢٪ بدل ٣٪ — عكس المطلوب.
--
-- شرطي: بيضيف صف بس للنقلة اللي ماليهاش صف في op_split. أي نقلة ليها override موجود
-- بتتساب زي ما هي (نسبتها هي). التشغيل التاني = صفر صفوف.
-- القيم بتتقرا من الإعدادات وقت التشغيل (نفس اللي كانت بتتحسبلها)؛ ولو الإعداد مش موجود
-- بنستخدم افتراضيات الكود القديمة (١٢٪ إداري · ٥٪ عمولة · ٣٪ وكيل) — دي قيم تاريخية
-- متجمّدة، مش الافتراضي الجديد.
-- ============================================================================

CREATE TABLE IF NOT EXISTS op_split(
  id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
  admin_fee_pct REAL, diesel_margin_pct REAL, agent_commission_pct REAL,
  reason TEXT, set_by TEXT, set_at TEXT);

INSERT INTO op_split(operation, admin_fee_pct, diesel_margin_pct, agent_commission_pct, reason, set_by, set_at)
SELECT o.code,
       COALESCE(json_extract(p.v, '$.sales_layer.cases.single.admin_pct'), 0.12),
       COALESCE(json_extract(p.v, '$.sales_layer.cases.single.comm_pct'), 0.05),
       COALESCE(json_extract(p.v, '$.sales_layer.cases.single.agent_pct'), 0.03),
       'تثبيت النسب قبل تغيير الافتراضي (قرار محمد ٢٥ ديسمبر ٢٠٢٦)',
       'snapshot-20261225',
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM operations o
  LEFT JOIN settings p ON p.k = 'pricing'
 WHERE NOT EXISTS (SELECT 1 FROM op_split s WHERE s.operation = o.code);
