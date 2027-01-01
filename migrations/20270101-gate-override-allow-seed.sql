-- GATE-OVERRIDE-EMPTY-IS-NOT-A-GRANT (١ يناير ٢٠٢٧)
-- القايمة الفاضية كانت بتمنح المالك استثناء تلقائي في warngate.allowList()، فقفل الاستثناءات
-- ماكانش بيقفل. الكود بقى: القايمة الفاضية = مفيش استثناء.
-- الزرعة دي بتمنح المالك استثناءه بالاسم **مرة واحدة**، وبس لو المفتاح مش موجود خالص.
-- idempotent: لو المفتاح موجود بأي قيمة — حتى [] — مابتلمسوش.
INSERT INTO settings(k, v)
SELECT 'gate_override_allow', '["elhadidi"]'
WHERE NOT EXISTS (SELECT 1 FROM settings WHERE k = 'gate_override_allow');
