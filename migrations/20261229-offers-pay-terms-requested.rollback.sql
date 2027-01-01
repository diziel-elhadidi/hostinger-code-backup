-- ROLLBACK لـmigrations/20261229-offers-pay-terms-requested.sql (SQLite 3.35+)
--   البيانات اللي اتكتبت في العمود بتضيع — خد نسخة قبل التنفيذ.
ALTER TABLE offers DROP COLUMN pay_terms_requested;
