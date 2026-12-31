-- ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:١٢ص): جدول النسب المتجمّدة على النقلة — **الجدول بس**.
-- بيتعمل **قبل** ترحيل النسب (mig-ratios-cases-1226.sql) عشان tripsplit.freezeRates يلاقي مكانه.
-- مفيش أي INSERT هنا: قرار «الإصلاح بس» — مفيش لقطة لنسب قديمة على النقلات الموجودة.
CREATE TABLE IF NOT EXISTS op_split (
  id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
  admin_fee_pct REAL, diesel_margin_pct REAL, agent_commission_pct REAL,
  reason TEXT, set_by TEXT, set_at TEXT);
