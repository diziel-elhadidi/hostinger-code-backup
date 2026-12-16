-- ============================================================================
-- ٢٠٢٦-١٢-١٦ · external_trips: أعمدة الأماكن والحمولة (قرار محمد، بند ٤)
--
-- ليه: سوق الرحلات الخارجية (GET /api/external-trips/market، external.js:69)
-- بيقرا from_place, to_place, trip_scope, tons، ومفيش منهم ولا عمود على برود
-- → 500 «no such column: from_place».
--
-- tons هنا مش مكرر مع trucks.tons: ده الحمولة اللي بيكتبها صاحب الرحلة لكل نقلة
-- (اختياري، 0–1000 طن، external.js:35)، أما trucks.tons فسعة العربية.
--
-- اللي بيكتب فيهم: external.js create() (INSERT في external.js:41).
-- ⚠️ نفس الـINSERT بيكتب ١٤ عمود تاني مش موجودين على برود (code, plate, driver_name,
-- driver_phone, cargo, cargo_type, currency, ack_text, ack_at, notes, approved_by,
-- approved_at, reject_reason, done_at) — مش في الترحيل ده لأنهم مش في القرار.
-- لحد ما يتقرروا، تسجيل الرحلة نفسه هيفضل بيفشل، والأعمدة دي مش هيتكتب فيها.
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
COMMIT;

-- التحقق: PRAGMA table_info(external_trips);  -- ١٢ عمود
--         PRAGMA integrity_check;             -- ok
-- الرجوع: مفيش. أعمدة جديدة فاضية.
