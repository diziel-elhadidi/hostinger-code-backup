-- ============================================================================
-- 2026-12-25 — تدقيق مالي على القيود اليدوية: تريجرات fin_audit على gl_entries و gl_lines
--
-- الحالة: **ملف جاهز — مش مطبَّق على أي قاعدة.** (لا تيست ولا برود)
--   ده تغيير سكيما ومحتاج موافقة محمد قبل التطبيق. الأمر جاي من Main بتاريخ ٢٥ ديسمبر ٢٠٢٦:
--   «اكتب ملف migration جاهز في الفرع، بس متطبّقهوش على أي قاعدة — ده schema change ومحتاج موافقة محمد».
--
-- ليه: `fin_audit` هو سجل التدقيق المالي الوحيد اللي بيتكتب من القاعدة نفسها (تريجرات على ١٥ جدول:
--   custody, expenses, ledger, tax_payments, bol_payments, shortages, hr_pay, ...). القيود اليدوية
--   (gl_entries / gl_lines) — وهي الكتابة المالية اليدوية الوحيدة في النظام — مش مغطّاة بأي تريجر،
--   يعني أي كتابة عليها من مسار كود جديد أو SQL مباشر مش هتظهر في fin_audit.
--
-- اللي بيعمله: كل INSERT/UPDATE/DELETE على gl_entries أو gl_lines بيتسجل في fin_audit
--   (الجدول + العملية + رقم القيد + الإجمالي + الحالة + قبل/بعد + مين).
--   مابيغيّرش أي قيمة ومابيمنعش أي كتابة — تسجيل بس. الحارس (منع تعديل قيد معتمد) موجود في gl.js.
--
-- المتطلب: جدول fin_audit موجود (fin-audit-schema.js بينشئه في كل بيئة).
-- التكرار: كل التريجرات IF NOT EXISTS — تشغيل الملف مرتين = صفر تغيير.
-- ============================================================================

-- ---------- gl_entries ----------
CREATE TRIGGER IF NOT EXISTS fin_audit_gl_entries_i AFTER INSERT ON gl_entries BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'gl_entries','insert',NEW.no,NEW.total,NULL,NEW.status,
    -- عدد السطور مش هنا: السطور بتتكتب بعد الرأس، فالعد في لحظة الـINSERT دايمًا صفر (رقم غلط في سجل تدقيق أسوأ من غيابه).
    'entry_date='||COALESCE(NEW.entry_date,'')||'; currency='||COALESCE(NEW.currency,'')||
    '; created_by='||COALESCE(NEW.created_by,''));
END;

CREATE TRIGGER IF NOT EXISTS fin_audit_gl_entries_u AFTER UPDATE ON gl_entries BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'gl_entries','update',NEW.no,NEW.total,NULL,NEW.status,
    'status:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||
    '; total:'||COALESCE(OLD.total,'')||'>'||COALESCE(NEW.total,'')||
    '; entry_date:'||COALESCE(OLD.entry_date,'')||'>'||COALESCE(NEW.entry_date,'')||
    '; currency:'||COALESCE(OLD.currency,'')||'>'||COALESCE(NEW.currency,'')||
    '; posted_by='||COALESCE(NEW.posted_by,'')||'; approved_by='||COALESCE(NEW.approved_by,''));
END;

CREATE TRIGGER IF NOT EXISTS fin_audit_gl_entries_d AFTER DELETE ON gl_entries BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'gl_entries','delete',OLD.no,OLD.total,NULL,OLD.status,
    'was entry_date='||COALESCE(OLD.entry_date,'')||'; was created_by='||COALESCE(OLD.created_by,'')||
    '; was posted_by='||COALESCE(OLD.posted_by,'')||'; was approved_by='||COALESCE(OLD.approved_by,''));
END;

-- ---------- gl_lines ----------
-- ref هنا = entry_id بتاع الأب (التريجر مش عارف رقم القيد من غير subquery، ورقم الأب بيتغير في نفس اللحظة).
CREATE TRIGGER IF NOT EXISTS fin_audit_gl_lines_i AFTER INSERT ON gl_lines BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'gl_lines','insert','entry:'||NEW.entry_id,
    CASE WHEN COALESCE(NEW.debit,0)<>0 THEN NEW.debit ELSE NEW.credit END,
    NEW.party_code,NULL,
    'account='||COALESCE(NEW.account_code,'')||'; debit='||COALESCE(NEW.debit,0)||'; credit='||COALESCE(NEW.credit,0));
END;

CREATE TRIGGER IF NOT EXISTS fin_audit_gl_lines_u AFTER UPDATE ON gl_lines BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'gl_lines','update','entry:'||NEW.entry_id,
    CASE WHEN COALESCE(NEW.debit,0)<>0 THEN NEW.debit ELSE NEW.credit END,
    NEW.party_code,NULL,
    'account:'||COALESCE(OLD.account_code,'')||'>'||COALESCE(NEW.account_code,'')||
    '; debit:'||COALESCE(OLD.debit,0)||'>'||COALESCE(NEW.debit,0)||
    '; credit:'||COALESCE(OLD.credit,0)||'>'||COALESCE(NEW.credit,0));
END;

CREATE TRIGGER IF NOT EXISTS fin_audit_gl_lines_d AFTER DELETE ON gl_lines BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'gl_lines','delete','entry:'||OLD.entry_id,
    CASE WHEN COALESCE(OLD.debit,0)<>0 THEN OLD.debit ELSE OLD.credit END,
    OLD.party_code,NULL,
    'was account='||COALESCE(OLD.account_code,'')||'; was debit='||COALESCE(OLD.debit,0)||'; was credit='||COALESCE(OLD.credit,0));
END;
