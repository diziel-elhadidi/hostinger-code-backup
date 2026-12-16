-- S14 rollback: بيشيل التريجرز والجدول المساعد وعلم التركيب. مبيلمسش أي صف في trucks.
-- عمود trucks.plate_key بيفضل (فاضي/غير مستخدم) — SQLite ممكن تشيل عمود بـDROP COLUMN لكن مش لازم، وبنتجنب أي تغيير تاني على trucks.
DROP TRIGGER IF EXISTS trg_s14_ai;
DROP TRIGGER IF EXISTS trg_s14_au;
DROP TRIGGER IF EXISTS trg_s14_ad;
DROP TABLE IF EXISTS truck_plate_ops;
DELETE FROM settings WHERE k IN ('s14_plate_ops_v1','s14_plate_ops_v2');
