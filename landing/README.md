# landing/ — صفحة الهبوط (diziel.com)

دي نسخة المصدر لصفحة الهبوط اللي بتخدم على **https://diziel.com** (docroot على السيرفر:
`~/domains/diziel.com/public_html`). اتنسخت من الملفات الشغالة على السيرفر يوم 2026-12-09.

## إيه اللي جوه
- `index.html` — صفحة الهبوط (SPA: الراوتر بيشتغل على الهاش، و`pathnameToHash` بيحوّل المسارات المباشرة زي `/ar/apps` لهاش).
- `entry.js` / `entry.css` — بناء التطبيق. نسخة الملفين في `?v=` جوه `index.html` لازم تطابق الـmd5 بتاعهم (بيمنع الكاش القديم).
- `seo.css`, `site-search.css`, `site-search.js`, `search-index.json` — السيو والبحث.
- `ar/`, `en/`, `prerender/`, `privacy/`, `account-deletion/`, `guide/` — صفحات مترجمة/مُهيّأة لمحركات البحث.
- الصور والفونتات والفيديوهات الصغيرة في الجذر و`img/` و`fonts/` و`videos/` و`voices/` و`help-videos/` و`game/` و`hq/`.
- `.htaccess` — قواعد التوجيه: SPA fallback، منع كاش html/js/css، بلوك ملفات الباك أب، و301 من `www.diziel.com` لـ`diziel.com`.

## اللي مش في الريبو (وبيفضل على السيرفر)
- `map/` (770 ميجا: `arab-20261204.pmtiles` 643 ميجا + `egypt.pmtiles` 162 ميجا) — بلاطات الخريطة.
- `download/` (180 ميجا: `diziel-client.apk` 64 ميجا، `diziel-partner.apk` 65 ميجا، `diziel-staff.apk` 59 ميجا).
الاتنين متسجلين في `.gitignore` ومش جزء من الكوميت.

## إزاي بتتنشر
1. عدّل الملفات هنا (أو على السيرفر لو التعديل طارئ)، والأصل هو اللي في الريبو.
2. ارفع الملفات المعدّلة على docroot: `rsync -a landing/ ~/domains/diziel.com/public_html/` (من غير `--delete` عشان `map/` و`download/` يفضلوا).
3. لو `entry.js` أو `entry.css` اتغيروا: حدّث `?v=` في `index.html` بالـmd5 الجديد للملف.
4. راجع بعد الرفع: `curl -sI https://diziel.com/` لازم 200، والـcanonical في الصفحة لازم يكون `https://diziel.com/`.

## الدومينات
- `diziel.com` = الدومين الرسمي (canonical).
- `www.diziel.com` و`diziel.app` و`www.diziel.app` و`new.diziel.app` → 301 على `https://diziel.com` مع الحفاظ على المسار.
- `ops.diziel.app` و`test.diziel.app` تطبيقات منفصلة، مش جزء من الصفحة دي.
