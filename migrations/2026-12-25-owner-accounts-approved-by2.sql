-- UI-114 (قرار محمد ٢٥ ديسمبر): حساب صرف مالك العربية بيتعتمد بموافقتين من شخصين مختلفين.
-- العمود nullable وفاضي في الأول. مفيش UPDATE ولا backfill ولا أي تعديل على صف موجود.
ALTER TABLE owner_pay_accounts ADD COLUMN approved_by2 TEXT;
