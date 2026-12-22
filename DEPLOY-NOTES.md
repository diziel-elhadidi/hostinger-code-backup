
## 2026-12-07 — نقل كود التيست للرئيسي + حادثة قاعدة البيانات

- باك أب قبل النقل: `backups/predeploy-20261207-105601/` (app.db + nodejs-src.tgz + public_html.tgz).
- النقل: نسخة التيست اتنقلت للرئيسي لكل الملفات المشتركة، ما عدا: `public/index.html` (بيفضل نسخة برود + الاستامب)، `public/icons`, `public/img`, `node_modules`, `data`, `ops-data`, `backups`, `*.bak*`, `.env*`.
- الترحيل: 57 statement على `ops-data/app.db` (191 جدول، `operations.owner_ok` موجود).
- باتشات 2FA (`prod-secfix`, `prod-grace`): **متطبقة تاني** — `patch --dry-run` بيقول previously applied (موجودة في كود التيست).
- **`public/app.js`**: الباترن `public/app` في الاستثناء كان بيطابق `public/app.js` كمان، فالملف مااتنقلش أول مرة. اتنقل بعدها (md5 = نسخة التيست)، الباك أب: `public/app.js.bak-20261207-110903`.
- **حادثة**: `hostinger.js` اتنقل من التيست وكان فيه `DATA_DIR` مكتوب على `test.diziel.app/ops-data`، فالتطبيق على الرئيسي قرأ وكتب في قاعدة التيست من 11:02 لـ 11:13. اتصلّح برجوع `hostinger.js` من الباك أب (`hostinger.js.bak-20261207-111314`)، والعملية بقت على `dashboard.diziel.app/ops-data`. الكتابات في التيست في الفترة دي: 3 تسجيلات دخول (instinct) + 4 purge_drafts، مفيش بيانات عمل.
- **قاعدة مهمة**: `hostinger.js` ملف إعداد بيئة، ماينفعش يتنسخ من التيست. أي نقل جاي: استثنيه مع `public/index.html`.
- لسه مفتوح: `paylink.js` بيسقط على `https://test.diziel.app` لو `PUBLIC_URL` مش موجود؛ `db-aihq.js` مسار نسخه على فولدر التيست.

## 2026-12-22 — فجوات تغطية تيستات (من شغل فرع `instinct/docs-viewer-20261222`)

- **`det` (العطلة) و`weigh` (الكمية) مش مغطيين بتيست مسار حقيقي.** الـ`tag` بتاعهم متحقق في
  `test/uj-notif-tags-events.test.js` على مستوى `notify` بس — **المسار التجاري (`server.js` راوتس
  `POST /api/operations/<code>/detention` و`/detention/approve` والكمية) مش متغطي**.
  السبب: `server.js` بيصدّر `{ server, wrongApp }` مش راوتر، فالتيست لازم يفتح السيرفر على 127.0.0.1
  — والاستضافة بتمنع اللوكباك (شوف `test/_loopback.js`).
  **مترجعش تغطيتهم إلا بتيست لوكباك يتنفّذ فعلًا** — أول واحد يتكتب لما الـCI يرجع.
- **الـCI واقف من ٢٠ ديسمبر ٢٠٢٦:** ٤٩٩ فشل من ٥٠٠ تشغيل لـ`regression-sweep`، والـjob بيموت قبل
  أي خطوة (`steps: []`, `runner_name` فاضي). رسالة GitHub: مدفوعات الحساب فاشلة أو سقف الصرف.
  يعني **أي «CI أخضر» قبل كده مش دليل** — التيستات كانت بتتنفّذ على أجهزة الوكلاء بس.
- **حقيقة تركيب مهمة:** عميل النقلة في `compute` جاي من العرض (`of_ = off.get(o.offer)`) ولازم
  `of_.status === 'تم الاتفاق'`. من غير عرض متفق عليه، `o.client` فاضي → مفيش مشاركين في محادثة
  الرحلة ومحدش بياخد إشعار.
- **برود ما اتلمسش:** تصحيح أرقام الشركات (نقلها من `national_id` لـ`tax_no`/`commercial_reg`) و
  `persons.repair({apply:true})` (١٧٠ ربط + تسجيل أشخاص) **مستنيين النشر + نسخة احتياطية متحققة**.
