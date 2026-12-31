-- WIZ-PAY-REQUESTED (٢٩ ديسمبر ٢٠٢٦): اختيار العميل لجدول السداد يتسجل كـ«طلب» على الطلب،
--   من غير ما يلمس pay_terms (القيمة الملزمة بتتحدد من طبقة الائتمان — الحارس مكانه).
ALTER TABLE offers ADD COLUMN pay_terms_requested TEXT;
