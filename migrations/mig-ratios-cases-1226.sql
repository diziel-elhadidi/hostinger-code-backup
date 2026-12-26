-- 2026-12-26: ترحيل النسب — القيم الفعلية بتتقرا من sales_layer.cases.single/consolidated
-- (pricelayer.ratesFor('single') -> tripsplit.cfg())، مش من المستوى الأعلى.
-- الملف القديم 20261224-agent-comm-2pct.sql بيحدّث sales_layer.admin_pct وcomm_pct (مفاتيح مش مقروءة) ويسيب agent_pct => صفر أثر.
-- تجربة ناشفة على قيم برود:
--   قبل (0.12/0.05/0.03): عميل 13664 · مالك 9500 · وكيل 300 · ديزل 1664
--   بعد (0.03/0.20/0.02): عميل 12566 · مالك 8000 · وكيل 200 · ديزل 2166   <- المطلوب
UPDATE settings SET v = json_set(v, '$.sales_layer.cases.single.admin_pct', 0.03)
 WHERE k='pricing' AND json_extract(v,'$.sales_layer.cases.single.admin_pct') = 0.12;
UPDATE settings SET v = json_set(v, '$.sales_layer.cases.single.comm_pct', 0.20)
 WHERE k='pricing' AND json_extract(v,'$.sales_layer.cases.single.comm_pct') = 0.05;
UPDATE settings SET v = json_set(v, '$.sales_layer.cases.single.agent_pct', 0.02)
 WHERE k='pricing' AND json_extract(v,'$.sales_layer.cases.single.agent_pct') = 0.03;
UPDATE settings SET v = json_set(v, '$.sales_layer.cases.consolidated.admin_pct', 0.03)
 WHERE k='pricing' AND json_extract(v,'$.sales_layer.cases.consolidated.admin_pct') = 0.12;
UPDATE settings SET v = json_set(v, '$.sales_layer.cases.consolidated.comm_pct', 0.20)
 WHERE k='pricing' AND json_extract(v,'$.sales_layer.cases.consolidated.comm_pct') = 0.05;
UPDATE settings SET v = json_set(v, '$.sales_layer.cases.consolidated.agent_pct', 0.02)
 WHERE k='pricing' AND json_extract(v,'$.sales_layer.cases.consolidated.agent_pct') = 0.03;
