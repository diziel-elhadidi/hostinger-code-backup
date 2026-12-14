> ⚠️ تيست وبرود اتأرشفوا 2026-12-14 — البيئة الوحيدة dashboard.diziel.app. المستند ده تاريخي.

# تشغيل تيست — ملاحظات عملية (test.diziel.app)

## الريستارت (مهم)
`touch ~/domains/test.diziel.app/restart.txt` **مابيعملش ريستارت** — جرّبته مرتين والسيرفر فضل شغال بالكود القديم.

الطريقة الشغالة:

    pgrep -f "lsnode:/home/u203575446/domains/test.diziel.app/nodejs/"
    kill -TERM <pid>

السيرفر بيرجع لوحده في ٢٠–٣٠ ثانية (الـsupervisor بيرفع عملية جديدة). تأكد بعدها:

    curl -s -o /dev/null -w "%{http_code}\n" https://test.diziel.app/api/health?k=<TOKEN>

**افحص دايمًا إن الكود الجديد شغال فعلًا** (سلوك من الـAPI أو grep على الملف المخدوم)، مش بس إن الملف اتكتب على السيرفر — أول مرة مشي patch على السيرفر ومكانش شغال لأن الريستارت ماحصلش.

## بوابة الدخول
- `DZOPS_TOKEN` في `/proc/<lsnode pid>/environ`. الكوكي بيتحط بـ`GET /<أي مسار>?k=<TOKEN>` (بيرجّع 302 + `Set-Cookie: dzops=...`).
- من غير كوكي: `/api/*` بترجّع 403، والصفحات بترجّع صفحة ودّية.

## قفل تيست (من ١٠ ديسمبر)
- `.htaccess` في `~/domains/test.diziel.app/public_html/` فيه Basic Auth على كل الموقع.
- **مستثنى**: `/api/` (التطبيقات واللقطات) و`/terms/` (صفحة الشروط عامة).
- الباسورد في الخزنة باسم «Diziel TEST — Basic Auth (test.diziel.app)»، والملف `.htpasswd` لازم يكون **chmod 644** — بـ640 المصادقة بتفشل بلا أي رسالة واضحة.
- `robots.txt` بيقفل الكل، وهيدر `X-Robots-Tag: noindex, nofollow, noarchive` موجود من ٥ ديسمبر.

## قاعدة البيانات
- قاعدة تيست منفصلة تمامًا عن برود: `~/domains/test.diziel.app/ops-data/app.db` (٢١٩ مستخدم / ٥٩٨ عملية / ٤٤٩ فاتورة في ٩ ديسمبر).
- `ops.diziel.app` هي اللي فيها `SetEnv DATA_DIR /home/u203575446/ops-data` (١٧١ / ٥٨١ / ٤٤٧).
- أي كتابة SQL مباشرة محتاجة ريستارت (الكاش في `computeAll`).

## نسخ احتياطية قبل أي تعديل
`cp -p file file.bak-$(date +%Y%m%d-%H%M)` — وخد بالك إن `date` على السيرفر UTC، فاسم النسخة هيبقى بتاريخ اليوم اللي فات لو الوقت بعد منتصف الليل بتوقيت القاهرة.
