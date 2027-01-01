-- ROLLBACK لـmigrations/20261229-ops-trailer-plate.sql
--   SQLite 3.35+ بيدعم DROP COLUMN.
--   ملاحظة: البيانات اللي اتكتبت في العمود بتضيع بالـrollback — خد نسخة قبل التنفيذ.
ALTER TABLE operations DROP COLUMN trailer_plate;
