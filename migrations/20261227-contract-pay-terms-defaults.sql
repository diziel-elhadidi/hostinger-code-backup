-- ============================================================================
-- 2026-12-27 — contract_pay_terms: شيل الافتراضي ١٠/٦٠/٣٠ من الأعمدة التلاتة
--
-- العيب المقاس: الجدول الموجود على برود لسه بالافتراضي القديم
--   deposit_pct DEFAULT 10 · after_load_pct DEFAULT 60 · before_unload_pct DEFAULT 30
-- و`schemafix.js:102` بيعمل CREATE TABLE IF NOT EXISTS فما بيغيّرش جدول موجود.
-- أي صف يتعمل من غير ما يحدد النسب كان بياخد ٦٠/٣٠، واللي بيحسب فعليًا
-- (paysched.js → meta.js DEFAULT_SETTINGS) بيقول ٥٠/٤٠.
--
-- إعادة بناء الجدول (SQLite): الأعمدة الـ١٢ زي ما هي بالحرف، وأعمدة النسب **بلا DEFAULT**
-- (قرار محمد ٢٧ ديسمبر: «الافتراضي مكان واحد» — meta.js DEFAULT_SETTINGS). NULL = امشي على الإعدادات.
-- الصفوف الموجودة بتتنقل بقيمها ومعرّفاتها.
-- التشغيل التاني = نفس النتيجة (idempotent)، وops/migrate.js بيتخطاه بالاسم أصلًا.
--
-- مفيش تنفيذ على برود من هنا: بيتنفذ بصف نشر + موافقة محمد.
-- ============================================================================
CREATE TABLE contract_pay_terms_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  code TEXT,
  name TEXT,
  deposit_pct REAL,            -- بلا افتراضي: NULL = امشي على meta.DEFAULT_SETTINGS
  after_load_pct REAL,         -- الافتراضي مكان واحد (قرار محمد ٢٧ ديسمبر)
  before_unload_pct REAL,
  active INTEGER DEFAULT 1,
  notes TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT,
  updated_at TEXT
);
INSERT INTO contract_pay_terms_new (id, party_code, code, name, deposit_pct, after_load_pct, before_unload_pct, active, notes, created_at, created_by, updated_at)
  SELECT id, party_code, code, name, deposit_pct, after_load_pct, before_unload_pct, active, notes, created_at, created_by, updated_at
  FROM contract_pay_terms;
DROP TABLE contract_pay_terms;
ALTER TABLE contract_pay_terms_new RENAME TO contract_pay_terms;
