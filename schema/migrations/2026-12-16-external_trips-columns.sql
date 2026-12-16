-- ============================================================================
-- ٢٠٢٦-١٢-١٦ · external_trips: الأماكن والحمولة + أعمدة تسجيل الرحلة والموافقة (قرار محمد)
--
-- ليه: سوق الرحلات الخارجية (GET /api/external-trips/market، external.js:69)
-- بيقرا from_place, to_place, trip_scope, tons، ومفيش منهم ولا عمود على برود
-- → 500 «no such column: from_place».
--
-- tons هنا مش مكرر مع trucks.tons: ده الحمولة اللي بيكتبها صاحب الرحلة لكل نقلة
-- (اختياري، 0–1000 طن، external.js:35)، أما trucks.tons فسعة العربية.
--
-- اللي بيكتب فيهم (قاعدة «مفيش عمود من غير كاتب»، قرار محمد): كل الـ١٨ ليهم كاتب في external.js:
--   INSERT في create() (external.js:41): from_place, to_place, trip_scope, tons, code, plate,
--     driver_name, driver_phone, cargo, cargo_type, currency, ack_text, ack_at, notes
--   complete (external.js:51): done_at
--   approve / reject (external.js:59-60): approved_by, approved_at, reject_reason
-- اتقسموا قبل الإضافة: مفيش ولا عمود منهم من غير كاتب، فمفيش عمود ميت.
--
-- ⚠️ يتشغّل مرة واحدة على قاعدة موجودة، قبل نشر الكود. متنفذش على برود من غير قرار محمد.
--    التشغيل التاني بيقف بـ «duplicate column name: from_place» من غير ما يغيّر حاجة.
--    قاعدة فاضية: مش محتاجاه — schema/prod-schema-20261216.sql فيه الأعمدة.
-- ============================================================================
BEGIN;
ALTER TABLE external_trips ADD COLUMN from_place TEXT;
ALTER TABLE external_trips ADD COLUMN to_place TEXT;
ALTER TABLE external_trips ADD COLUMN trip_scope TEXT;
ALTER TABLE external_trips ADD COLUMN tons REAL;
ALTER TABLE external_trips ADD COLUMN code TEXT;
ALTER TABLE external_trips ADD COLUMN plate TEXT;
ALTER TABLE external_trips ADD COLUMN driver_name TEXT;
ALTER TABLE external_trips ADD COLUMN driver_phone TEXT;
ALTER TABLE external_trips ADD COLUMN cargo TEXT;
ALTER TABLE external_trips ADD COLUMN cargo_type TEXT;
ALTER TABLE external_trips ADD COLUMN currency TEXT;
ALTER TABLE external_trips ADD COLUMN ack_text TEXT;
ALTER TABLE external_trips ADD COLUMN ack_at TEXT;
ALTER TABLE external_trips ADD COLUMN notes TEXT;
ALTER TABLE external_trips ADD COLUMN approved_by TEXT;
ALTER TABLE external_trips ADD COLUMN approved_at TEXT;
ALTER TABLE external_trips ADD COLUMN reject_reason TEXT;
ALTER TABLE external_trips ADD COLUMN done_at TEXT;
COMMIT;

-- التحقق: PRAGMA table_info(external_trips);  -- ٢٦ عمود
--         PRAGMA integrity_check;             -- ok
-- الرجوع: مفيش. أعمدة جديدة فاضية.
