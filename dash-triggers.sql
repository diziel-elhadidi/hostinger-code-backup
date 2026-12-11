-- CH-105 dash-triggers.sql — قفل موافقة المالك على سجل البنود. ده الملف الوحيد اللي فيه منطق القاعدة.
-- بينفّذه db.js وقت الإقلاع (مرة واحدة، جوه معاملة، بعد نسخة احتياطية). ما فيهوش BEGIN ولا COMMIT.
--
-- الجداول اللي بيمسّها:
--   dash_items  : ٣ أعمدة جديدة، وتعديل تريجر، وتريجرين جداد
--   dash_events : التريجرات بتكتب فيه
--   dash_ctx    : التريجرات بتقرا منه actor
--
-- الاختبار على نسخة من قاعدة برود (مش القاعدة نفسها)، والأمرين يتشغلوا من فولدر فيه الملفين:
--   sqlite3 copy.db "CREATE TABLE ch105_test_copy(x)"
--   sqlite3 copy.db < dash-triggers-test.sql > ch105-out.txt 2>&1
-- سطر ch105_test_copy علامة إنك متأكد إنها نسخة: من غيره الاختبار بيقف قبل أي تغيير.
--
-- الحكم: PASS في C1 و T01..T12 و C2، و«ok»، وآخر سطر END OF FILE. أي FAIL أو سطر ناقص = فشل.
-- رسائل خطأ متوقعة في T02 T03 T04 T08 T09 T11 بس.
--
--   C1: بعد التركيب البنود والأحداث والقديم والفهارس زي قبل، والتريجرات +2 | فشل = داتا اتغيرت أو تريجر ضاع
--   T01: إدخال بند مستني الموافقة وحالته مفتوح ينجح | فشل = مفيش بند اتسجل
--   T02: تحويل المستني لـ«خلص» (بمراجعة كاملة) يترفض | فشل = البند اتقفل من غير موافقة
--   T03: تحويل المستني لـ«معتمد» يترفض | فشل = البند اتعمد من غير موافقة
--   T04: إلغاء طلب الموافقة (١←٠) يترفض | فشل = القفل يتلف بخطوتين
--   T05: تغيير حالة المستني لـ«شغال» ينجح | فشل = التريجر بيمنع شغل عادي
--   T06: منح الموافقة (١←٢) ينجح ويتسجل في التلات أحداث | فشل = المنح ما اتنفذش أو ما اتسجلش
--   T07: بعد الموافقة التحويل لـ«خلص» ينجح | فشل = القفل فضل مقفول بعد الموافقة
--   T08: طلب موافقة على بند مقفول يترفض | فشل = بقى فيه بند مقفول ومستني
--   T09: إدخال بند مقفول ومستني يترفض | فشل = الإدخال بيعدي من القفل
--   T10: بند عادي (موافقة ٠) يتقفل «خلص» بمراجعة زي الأول | فشل = التريجر كسر البنود القديمة
--   T11: «خلص» من غير مراجعة لسه مرفوض (قيد برود القديم) | فشل = القيد القديم اتأثر
--   T12: تغيير المسؤول والحالة لسه بيتسجلوا في الأحداث | فشل = تعديل dash_items_ev_upd ضيّع التسجيل القديم
--   C2: بعد ROLLBACK الأعداد زي ما كانت بعد التركيب | فشل = بيانات الاختبار فضلت

ALTER TABLE dash_items ADD COLUMN owner_approval INTEGER NOT NULL DEFAULT 0;   -- 0 مش مطلوبة · 1 مستني · 2 تمت
ALTER TABLE dash_items ADD COLUMN owner_approved_by TEXT;
ALTER TABLE dash_items ADD COLUMN owner_approved_at TEXT;

-- نص تريجر برود الحالي بالحرف + تسجيل الأعمدة التلاتة
DROP TRIGGER IF EXISTS dash_items_ev_upd;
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

-- القفل: مستني موافقة ما يتقفلش، وطلب الموافقة ما يتلغيش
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
