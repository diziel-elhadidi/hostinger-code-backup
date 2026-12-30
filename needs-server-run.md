# بنود محتاجة تشغيل من شجرة السيرفر (قايمة C)

التيستات دي بتستعمل `test/_harness` + `envguard` الحقيقي، واللي بيرفض أي مسار مش
`/home/u203575446/domains/test.diziel.app`. المسار ده مش موجود في بيئة الوكيل، فمحصلة الاتجاهين
محتاجة تشغيل من شجرة السيرفر (وكيل النشر) أو من CI.

| البند | ملف التيست | كوميت البناء (S) | ملاحظة |
|---|---|---|---|
| WEIGH-CANCELED-FILTER | `test/weigh-canceled-trip.test.js` | `5dd8d708` | أخضر ٧/٧ على HEAD محليًا؛ فحص الأب محتاج الشجرة |
| UJ-MONEY-BUMP-1 | `test/uj-money-bump-raw-write.test.js` | `9b786b0d` | التيست جاي مع كوميت البناء |
| UJ-NOTES | `test/uj-migration-idempotent.test.js` | `90b780dd` | التيست جاي مع كوميت البناء (٨ فحوص) |
| OWNER-INSURANCE-PCT | `test/owner-insurance-pct.test.js` | `44fcfbb` | SPLIT-SINGLE-SOURCE: لازم يتشغّل من شجرة السيرفر (envguard بيرفض مسار الوكيل). بيتحقق من سطر تأمين المالك في التوزيع — اتأكد إنه لسه بياخد السعر الصريح (calc) مش مسار النقلة |
| TRIP-SPLIT-87-8-5 | `test/trip-split-87-8-5.test.js` | `44fcfbb` | نفس السبب (envguard). بيتحقق من سطور linesFor على سعر صريح — اتأكد إنه لسه شغال بعد ما /api/trip-split بقى ياخد المدخلات من النقلة |

## عيب منتج مسجّل (مش من عيوب قايمة C، ومتصلحش هنا)

- `public/site-preview-v1/prerender/ar.html` و`en.html` (الصفحتين الرئيسيتين) من غير أي
  JSON-LD خالص، بينما باقي صفحات الـprerender فيها `Organization` + `BreadcrumbList`
  (و`faq.html` فيها `FAQPage`). يعني الصفحتين اللي عليهم السيو كله هما الوحيدين الناقصين
  في البيانات المنظمة. اتلاحظ في تيست `test/uj-seo-6-sharp.test.js` (UJ-SEO-6).

## LEGAL-APEX-STALE-COPY — اتراجع عنه (مش عيب)

كان مسجّل إن أبيكس `diziel.com/account-deletion/` بيرجّع «٣٠ يومًا» لنقاط التتبع. بإعادة الجلب مع `?v=<timestamp>` رجّع «٩٠ يومًا» في كل المحاولات (٢٥ ديسمبر ٨:١٦ م)، ووكيل النشر أكد ٩٠ في ١٠ من ١٠ بـno-cache. اللي شفته كان نسخة محفوظة. القرار ٩٠ مطبّق على كل الهوستات.

## دين الإثبات
- قايمة «دليل وجود» كاملة (٤٠ بند) + تصحيح حكم «ملفات موديول مش موجودة» + العيوب المسجّلة بالاسم: شوف `existence-debt.md`.
