-- CH-105 triggers.sql — اختبار على نسخة بس. ممنوع على قاعدة برود نفسها.
--
-- الجداول اللي بيمسّها (النسخة تتعمل منها بس):
--   dash_items  : ٣ أعمدة جديدة، وتريجرات
--   dash_events : التريجرات بتكتب فيه
--   dash_ctx    : التريجرات بتقرا منه actor (لازم الصف id=1)
--
-- عمل النسخة والتشغيل (على السيرفر):
--   sqlite3 <قاعدة برود> ".dump dash_items% dash_events dash_ctx idx_dash_items%" | sqlite3 /tmp/ch105-copy.db
--   sqlite3 /tmp/ch105-copy.db < triggers.sql > ch105-out.txt 2>&1
--   rm /tmp/ch105-copy.db
-- محتاج sqlite3 نسخة 3.31 أو أحدث. بيتشغل مرة واحدة على نسخة جديدة.
-- الملف بيقف من أول خطوة لو القاعدة فيها جدول users (يعني مش نسخة مصغرة).
-- الناتج فيه أعداد ورسائل بس، من غير عناوين أو أي محتوى من البنود.
--
-- رسائل الخطأ المتوقعة (طبيعية): في T02 و T03 و T04 و T08 و T09 و T11.
-- أي PARSE error، أو خطأ في الخطوات ١ لـ ٣، أو خطأ في اختبار تاني = فشل.
-- الحكم: لازم يطلع PASS لكل من T01..T12 و C1 و C2، وآخر سطر «END OF FILE».
-- أي FAIL أو سطر ناقص = التريجر فشل.
--
-- الاختبارات (المفروض يحصل | معنى الفشل):
--   T01: إدخال بند مستني الموافقة وحالته مفتوح ينجح | FAIL = مفيش بند اتسجل
--   T02: تحويل المستني لـ«خلص» (بمراجعة كاملة) يترفض | FAIL = البند اتقفل من غير موافقة
--   T03: تحويل المستني لـ«معتمد» يترفض | FAIL = البند اتعمد من غير موافقة
--   T04: إلغاء طلب الموافقة (١←٠) يترفض | FAIL = القفل يتلف بخطوتين
--   T05: تغيير حالة المستني لـ«شغال» ينجح | FAIL = التريجر بيمنع شغل عادي
--   T06: منح الموافقة (١←٢) ينجح ويتسجل في التلات أحداث | FAIL = المنح ما اتنفذش أو ما اتسجلش
--   T07: بعد الموافقة التحويل لـ«خلص» ينجح | FAIL = القفل فضل مقفول بعد الموافقة
--   T08: طلب موافقة على بند مقفول يترفض | FAIL = بقى فيه بند مقفول ومستني
--   T09: إدخال بند مقفول ومستني يترفض | FAIL = الإدخال بيعدي من القفل
--   T10: بند عادي (موافقة ٠) يتقفل «خلص» بمراجعة زي الأول | FAIL = التريجر كسر البنود القديمة
--   T11: «خلص» من غير مراجعة لسه مرفوض (قيد برود القديم) | FAIL = القيد القديم اتأثر
--   T12: تغيير المسؤول والحالة لسه بيتسجلوا في الأحداث | FAIL = تعديل dash_items_ev_upd ضيّع التسجيل القديم
--   C1: الأعداد بعد التركيب: البنود والأحداث والقديم والفهارس زي قبل، والتريجرات +2 | FAIL = التركيب غيّر داتا أو ضيّع تريجر
--   C2: بعد ROLLBACK الأعداد ترجع زي ما كانت بعد التركيب | FAIL = بيانات الاختبار فضلت

.bail on
.headers off

.print '== STEP 0: sqlite version and safety check'
SELECT sqlite_version();
CREATE TEMP TABLE guard_copy_only(users_tables INTEGER CHECK (users_tables = 0));
INSERT INTO guard_copy_only SELECT count(*) FROM sqlite_master WHERE type='table' AND name='users';
SELECT 'dash_ctx row id=1: ' || count(*) FROM dash_ctx WHERE id=1;

.print '== STEP 1: counts before'
CREATE TEMP TABLE before AS SELECT (SELECT count(*) FROM dash_items) i, (SELECT count(*) FROM dash_events) e, (SELECT count(*) FROM dash_items WHERE legacy_no_review=1) l, (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items') t, (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL) x;
SELECT 'items=' || (SELECT count(*) FROM dash_items) || ' events=' || (SELECT count(*) FROM dash_events)
  || ' legacy=' || (SELECT count(*) FROM dash_items WHERE legacy_no_review=1)
  || ' triggers=' || (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items')
  || ' indexes=' || (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL);
SELECT 'trigger: ' || name FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items' ORDER BY name;

.print '== STEP 2: add columns and triggers (one transaction)'
BEGIN IMMEDIATE;
ALTER TABLE dash_items ADD COLUMN owner_approval INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dash_items ADD COLUMN owner_approved_by TEXT;
ALTER TABLE dash_items ADD COLUMN owner_approved_at TEXT;

DROP TRIGGER dash_items_ev_upd;
CREATE TRIGGER dash_items_ev_upd AFTER UPDATE ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'status', 'status', OLD.status, NEW.status,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.status IS NOT OLD.status;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'owner', 'owner', OLD.owner, NEW.owner,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.owner IS NOT OLD.owner;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'evidence', 'evidence_url', OLD.evidence_url, NEW.evidence_url,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.evidence_url IS NOT OLD.evidence_url;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'review', 'reviewed_by', OLD.reviewed_by, NEW.reviewed_by,
         (SELECT actor FROM dash_ctx WHERE id=1), NEW.review_evidence
  WHERE NEW.reviewed_by IS NOT OLD.reviewed_by;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'legacy_cleared', 'legacy_no_review', '1', '0',
         (SELECT actor FROM dash_ctx WHERE id=1), 'status changed on legacy row'
  WHERE OLD.legacy_no_review = 1 AND NEW.legacy_no_review = 0;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'owner_approval', 'owner_approval', OLD.owner_approval, NEW.owner_approval,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.owner_approval IS NOT OLD.owner_approval;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'owner_approved_by', 'owner_approved_by', OLD.owner_approved_by, NEW.owner_approved_by,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.owner_approved_by IS NOT OLD.owner_approved_by;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'owner_approved_at', 'owner_approved_at', OLD.owner_approved_at, NEW.owner_approved_at,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.owner_approved_at IS NOT OLD.owner_approved_at;
END;

CREATE TRIGGER dash_items_approval_lock_upd BEFORE UPDATE ON dash_items
WHEN (NEW.owner_approval = 1 AND NEW.status IN ('خلص','معتمد'))
  OR (OLD.owner_approval = 1 AND NEW.owner_approval = 0)
BEGIN
  SELECT RAISE(ABORT, 'موافقة المالك مطلوبة');
END;
CREATE TRIGGER dash_items_approval_lock_ins BEFORE INSERT ON dash_items
WHEN NEW.owner_approval = 1 AND NEW.status IN ('خلص','معتمد')
BEGIN
  SELECT RAISE(ABORT, 'موافقة المالك مطلوبة');
END;
COMMIT;

.print '== STEP 3: counts after install'
SELECT 'items=' || (SELECT count(*) FROM dash_items) || ' events=' || (SELECT count(*) FROM dash_events)
  || ' legacy=' || (SELECT count(*) FROM dash_items WHERE legacy_no_review=1)
  || ' triggers=' || (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items')
  || ' indexes=' || (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL);
SELECT 'trigger: ' || name FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items' ORDER BY name;
SELECT 'C1: ' || CASE WHEN (SELECT count(*) FROM dash_items)=i AND (SELECT count(*) FROM dash_events)=e
  AND (SELECT count(*) FROM dash_items WHERE legacy_no_review=1)=l
  AND (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items')=t+2
  AND (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL)=x
  THEN 'PASS' ELSE 'FAIL' END FROM before;

.print '== STEP 4: tests (inside a transaction that is rolled back)'
.bail off
BEGIN IMMEDIATE;
.print '-- T01'
INSERT INTO dash_items (code,title,status,owner,owner_approval,created_at,updated_at) VALUES ('ZZ-1','اختبار','مفتوح','المالك',1,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z');
SELECT 'T01: ' || CASE WHEN (SELECT owner_approval FROM dash_items WHERE code='ZZ-1')=1 THEN 'PASS' ELSE 'FAIL' END;
.print '-- T02'
UPDATE dash_items SET status='خلص', reviewed_by='ZZ', reviewed_at='2026-01-01', review_evidence='ZZ' WHERE code='ZZ-1';
SELECT 'T02: ' || CASE WHEN (SELECT status FROM dash_items WHERE code='ZZ-1')='مفتوح' THEN 'PASS' ELSE 'FAIL' END;
.print '-- T03'
UPDATE dash_items SET status='معتمد' WHERE code='ZZ-1';
SELECT 'T03: ' || CASE WHEN (SELECT status FROM dash_items WHERE code='ZZ-1')='مفتوح' THEN 'PASS' ELSE 'FAIL' END;
.print '-- T04'
UPDATE dash_items SET owner_approval=0 WHERE code='ZZ-1';
SELECT 'T04: ' || CASE WHEN (SELECT owner_approval FROM dash_items WHERE code='ZZ-1')=1 THEN 'PASS' ELSE 'FAIL' END;
.print '-- T05'
UPDATE dash_items SET status='شغال' WHERE code='ZZ-1';
SELECT 'T05: ' || CASE WHEN (SELECT status FROM dash_items WHERE code='ZZ-1')='شغال' THEN 'PASS' ELSE 'FAIL' END;
.print '-- T06'
UPDATE dash_items SET owner_approval=2, owner_approved_by='ZZ', owner_approved_at='2026-01-02T00:00:00Z' WHERE code='ZZ-1';
SELECT 'T06: ' || CASE WHEN (SELECT owner_approval FROM dash_items WHERE code='ZZ-1')=2 AND (SELECT count(*) FROM dash_events WHERE item_code='ZZ-1' AND kind IN ('owner_approval','owner_approved_by','owner_approved_at'))=3 THEN 'PASS' ELSE 'FAIL' END;
.print '-- T07'
UPDATE dash_items SET status='خلص', reviewed_by='ZZ', reviewed_at='2026-01-01', review_evidence='ZZ' WHERE code='ZZ-1';
SELECT 'T07: ' || CASE WHEN (SELECT status FROM dash_items WHERE code='ZZ-1')='خلص' THEN 'PASS' ELSE 'FAIL' END;
.print '-- T08'
UPDATE dash_items SET owner_approval=1 WHERE code='ZZ-1';
SELECT 'T08: ' || CASE WHEN (SELECT owner_approval FROM dash_items WHERE code='ZZ-1')=2 THEN 'PASS' ELSE 'FAIL' END;
.print '-- T09'
INSERT INTO dash_items (code,title,status,owner,owner_approval,created_at,updated_at) VALUES ('ZZ-2','اختبار','معتمد','المالك',1,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z');
SELECT 'T09: ' || CASE WHEN (SELECT count(*) FROM dash_items WHERE code='ZZ-2')=0 THEN 'PASS' ELSE 'FAIL' END;
.print '-- T10'
INSERT INTO dash_items (code,title,status,owner,owner_approval,created_at,updated_at) VALUES ('ZZ-3','اختبار','مفتوح','المالك',0,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z');
UPDATE dash_items SET status='خلص', reviewed_by='ZZ', reviewed_at='2026-01-01', review_evidence='ZZ' WHERE code='ZZ-3';
SELECT 'T10: ' || CASE WHEN (SELECT status FROM dash_items WHERE code='ZZ-3')='خلص' THEN 'PASS' ELSE 'FAIL' END;
.print '-- T11'
INSERT INTO dash_items (code,title,status,owner,owner_approval,created_at,updated_at) VALUES ('ZZ-4','اختبار','مفتوح','المالك',0,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z');
UPDATE dash_items SET status='خلص' WHERE code='ZZ-4';
SELECT 'T11: ' || CASE WHEN (SELECT status FROM dash_items WHERE code='ZZ-4')='مفتوح' THEN 'PASS' ELSE 'FAIL' END;
.print '-- T12'
UPDATE dash_items SET owner='كلود', status='شغال' WHERE code='ZZ-4';
SELECT 'T12: ' || CASE WHEN (SELECT count(*) FROM dash_events WHERE item_code='ZZ-4' AND kind IN ('owner','status'))=2 THEN 'PASS' ELSE 'FAIL' END;
ROLLBACK;

.print '== STEP 5: counts after rollback'
SELECT 'items=' || (SELECT count(*) FROM dash_items) || ' events=' || (SELECT count(*) FROM dash_events)
  || ' legacy=' || (SELECT count(*) FROM dash_items WHERE legacy_no_review=1)
  || ' triggers=' || (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items')
  || ' indexes=' || (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL);
SELECT 'C2: ' || CASE WHEN (SELECT count(*) FROM dash_items)=i AND (SELECT count(*) FROM dash_events)=e
  AND (SELECT count(*) FROM dash_items WHERE legacy_no_review=1)=l THEN 'PASS' ELSE 'FAIL' END FROM before;
PRAGMA integrity_check;
.print 'END OF FILE'
