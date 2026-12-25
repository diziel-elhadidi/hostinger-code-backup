# بنود محتاجة تشغيل من شجرة السيرفر (قايمة C)

التيستات دي بتستعمل `test/_harness` + `envguard` الحقيقي، واللي بيرفض أي مسار مش
`/home/u203575446/domains/test.diziel.app`. المسار ده مش موجود في بيئة الوكيل، فمحصلة الاتجاهين
محتاجة تشغيل من شجرة السيرفر (وكيل النشر) أو من CI.

| البند | ملف التيست | كوميت البناء (S) | ملاحظة |
|---|---|---|---|
| WEIGH-CANCELED-FILTER | `test/weigh-canceled-trip.test.js` | `5dd8d708` | أخضر ٧/٧ على HEAD محليًا؛ فحص الأب محتاج الشجرة |
| UJ-MONEY-BUMP-1 | `test/uj-money-bump-raw-write.test.js` | `9b786b0d` | التيست جاي مع كوميت البناء |
| UJ-NOTES | `test/uj-migration-idempotent.test.js` | `90b780dd` | التيست جاي مع كوميت البناء (٨ فحوص) |

## عيب منتج مسجّل (مش من عيوب قايمة C، ومتصلحش هنا)

- `public/site-preview-v1/prerender/ar.html` و`en.html` (الصفحتين الرئيسيتين) من غير أي
  JSON-LD خالص، بينما باقي صفحات الـprerender فيها `Organization` + `BreadcrumbList`
  (و`faq.html` فيها `FAQPage`). يعني الصفحتين اللي عليهم السيو كله هما الوحيدين الناقصين
  في البيانات المنظمة. اتلاحظ في تيست `test/uj-seo-6-sharp.test.js` (UJ-SEO-6).

## عيب نشر — UJ-LEGAL-TRACK-90 (اتقاس مباشر على الموقع ٢٥ ديسمبر)
- `https://diziel.com/account-deletion/` (العربي) لسه مكتوب فيه «نقاط موقع الرحلة: بتتمسح تلقائيًا بعد ٣٠ يومًا».
- `https://diziel.com/account-deletion/en/` (الإنجليزي) صح: «Trip location points: deleted automatically 90 days after capture».
- النسخة الصح الاتنين موجودة في كوميت `65e31234` (ops/patch-diziel-com-legal-20261222) — العربي مااتطبقش على الموقع.

## دين الإثبات
- قايمة «دليل وجود» كاملة (٤٠ بند) + تصحيح حكم «ملفات موديول مش موجودة» + العيوب المسجّلة بالاسم: شوف `existence-debt.md`.
