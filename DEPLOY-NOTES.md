
## 2026-12-07 — نقل كود التيست للرئيسي + حادثة قاعدة البيانات

- باك أب قبل النقل: `backups/predeploy-20261207-105601/` (app.db + nodejs-src.tgz + public_html.tgz).
- النقل: نسخة التيست اتنقلت للرئيسي لكل الملفات المشتركة، ما عدا: `public/index.html` (بيفضل نسخة برود + الاستامب)، `public/icons`, `public/img`, `node_modules`, `data`, `ops-data`, `backups`, `*.bak*`, `.env*`.
- الترحيل: 57 statement على `ops-data/app.db` (191 جدول، `operations.owner_ok` موجود).
- باتشات 2FA (`prod-secfix`, `prod-grace`): **متطبقة تاني** — `patch --dry-run` بيقول previously applied (موجودة في كود التيست).
- **`public/app.js`**: الباترن `public/app` في الاستثناء كان بيطابق `public/app.js` كمان، فالملف مااتنقلش أول مرة. اتنقل بعدها (md5 = نسخة التيست)، الباك أب: `public/app.js.bak-20261207-110903`.
- **حادثة**: `hostinger.js` اتنقل من التيست وكان فيه `DATA_DIR` مكتوب على `test.diziel.app/ops-data`، فالتطبيق على الرئيسي قرأ وكتب في قاعدة التيست من 11:02 لـ 11:13. اتصلّح برجوع `hostinger.js` من الباك أب (`hostinger.js.bak-20261207-111314`)، والعملية بقت على `dashboard.diziel.app/ops-data`. الكتابات في التيست في الفترة دي: 3 تسجيلات دخول (instinct) + 4 purge_drafts، مفيش بيانات عمل.
- **قاعدة مهمة**: `hostinger.js` ملف إعداد بيئة، ماينفعش يتنسخ من التيست. أي نقل جاي: استثنيه مع `public/index.html`.
- لسه مفتوح: `paylink.js` بيسقط على `https://test.diziel.app` لو `PUBLIC_URL` مش موجود؛ `db-aihq.js` مسار نسخه على فولدر التيست.
- **مسارات البوابة والقائمة البيضا (٢٢ ديسمبر ٢٠٢٦):** أي مسار جديد بيتنادى من حساب بوابة لازم يتضاف لقائمة مسارات البوابة في server.js:2251 — وإلا بيرجع ٤٠٣ «نوع حسابك بوابة» بصمت. حصلت مرتين: client-errors و docscore.
