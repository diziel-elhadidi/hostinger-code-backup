# UJ-SEO-ROBOTS-SITEMAP-DZCOM — `robots.txt` + `sitemap.xml` لـ `diziel.com`

محتاج تنفيذ بواسطة **وكيل النشر** على `~/domains/diziel.com/public_html`.

## الحالة قبل (مقيسة بـcurl في 2026-12-22)
- `sitemap.xml`: **٤٦ رابط**، منهم **٣٠ شاشة تطبيق داخلية** (`/ar/client/*` · `/ar/partner/*` · `/ar/staff/*` + نفسهم بالإنجليزي).
- `sitemap.xml` **مفيهوش** أي صفحة تسويقية حقيقية: لا `/prices` ولا `/routes` ولا `/trucks` ولا `/faq` ولا `/privacy` ولا `/terms` ولا `/account-deletion`.
- `robots.txt`: `User-agent: *` + `Allow: /` وبس — يعني شاشات التطبيق والبورتالات **مفتوحة للفهرسة**.

## الحالة بعد
- `sitemap.xml`: **٣٦ رابط**، كلهم صفحات عامة، وكل واحد اتأكد **200** بـcurl قبل ما يتكتب.
- `robots.txt`: ١٨ سطر `Disallow` على `/client/` · `/partner/` · `/staff/` · `/hq/` · `/ar/…` · `/en/…` · `/apps-preview/` · `/game/` · `/guide/` · `/map/` · `/api/` + سطر `Sitemap`.

## التشغيل
```sh
sh apply-seo.sh                       # ~/domains/diziel.com/public_html
sh apply-seo.sh /path/to/public_html  # للتيست
sh apply-seo.sh "" --commit
```
بياخد نسخة احتياطية في `backups/seo-<UTC>/`، وبيتحقق من: مفيش شاشة داخلية في sitemap · `Disallow` للشاشات · سطر `Sitemap` موجود · `/privacy/` و`/terms/` و`/account-deletion/` و`/ar/` و`/en/` في sitemap. أي فشل = خروج بكود ٢ من غير كوميت.

## اللي اتجرّب
اتنفّذ على نسخة مطابقة في `/tmp` — نجح، والنتيجة: ٣٦ رابط في sitemap · ١٨ `Disallow` في robots.
