-- CH-105: اختبار dash-triggers.sql. على نسخة بس. الشرح والمتوقع لكل اختبار في أول dash-triggers.sql.
.bail on
.headers off
.print '== STEP 0: version and copy marker'
SELECT sqlite_version();
SELECT count(*) FROM ch105_test_copy;
.print '== STEP 1: counts before'
CREATE TEMP TABLE before AS SELECT (SELECT count(*) FROM dash_items) i, (SELECT count(*) FROM dash_events) e, (SELECT count(*) FROM dash_items WHERE legacy_no_review=1) l, (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items') t, (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL) x;
SELECT 'items=' || (SELECT count(*) FROM dash_items) || ' events=' || (SELECT count(*) FROM dash_events) || ' legacy=' || (SELECT count(*) FROM dash_items WHERE legacy_no_review=1) || ' triggers=' || (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items') || ' indexes=' || (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL);
SELECT 'trigger: ' || name FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items' ORDER BY name;
.print '== STEP 2: apply dash-triggers.sql (one transaction, same file db.js runs)'
BEGIN IMMEDIATE;
.read dash-triggers.sql
COMMIT;
.print '== STEP 3: counts after install'
SELECT 'items=' || (SELECT count(*) FROM dash_items) || ' events=' || (SELECT count(*) FROM dash_events) || ' legacy=' || (SELECT count(*) FROM dash_items WHERE legacy_no_review=1) || ' triggers=' || (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items') || ' indexes=' || (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL);
SELECT 'trigger: ' || name FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items' ORDER BY name;
SELECT 'C1: ' || CASE WHEN (SELECT count(*) FROM dash_items)=i AND (SELECT count(*) FROM dash_events)=e AND (SELECT count(*) FROM dash_items WHERE legacy_no_review=1)=l AND (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items')=t+2 AND (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL)=x THEN 'PASS' ELSE 'FAIL' END FROM before;
.print '== STEP 4: tests (rolled back)'
.bail off
BEGIN IMMEDIATE;
UPDATE dash_ctx SET actor='ch105-test' WHERE id=1;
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
SELECT 'items=' || (SELECT count(*) FROM dash_items) || ' events=' || (SELECT count(*) FROM dash_events) || ' legacy=' || (SELECT count(*) FROM dash_items WHERE legacy_no_review=1) || ' triggers=' || (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='dash_items') || ' indexes=' || (SELECT count(*) FROM sqlite_master WHERE type='index' AND tbl_name='dash_items' AND sql IS NOT NULL);
SELECT 'C2: ' || CASE WHEN (SELECT count(*) FROM dash_items)=i AND (SELECT count(*) FROM dash_events)=e AND (SELECT count(*) FROM dash_items WHERE legacy_no_review=1)=l THEN 'PASS' ELSE 'FAIL' END FROM before;
PRAGMA integrity_check;
.print 'END OF FILE'
