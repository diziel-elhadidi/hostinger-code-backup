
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

## 2026-12-22 — docscore: شارات مدفونة + قرارين مستنيين محمد

- **الشارات الأربعة وسويب الانتهاء كانوا مدفونين في دمج.** `d376fcd6` (disp13 agent · ٢٠ ديسمبر) كتب
  `docscore.js` كامل بالشارات (٣٨٢ سطر) + `public/docscore.html` + `test/docscore-badges.test.cjs`،
  وبعده `4766b222` («merge: assist-docscore») دمج نسخة موازية وخد ناحية — فالمحتوى اتدفن والكوميت فضل
  ancestor. **الدرس: `git merge-base --is-ancestor` بيقول إن الكوميت في التاريخ، مش إن محتواه لسه في الملف.**
  اترجع في `0612e3bf` فوق النسخة الحالية (الإصلاحات اللاحقة `d80601c0` · `f34e2134` · `bf7fe339` فضلت).
- **`missing_codes[]` اتضاف جانب `missing[]`** — `missing[]` فضلت عربي زي ما هي (ناس بتستخدمها).
- **دلالة الرقم لسه مستنية قرار محمد** (شيت الخطة `1l3bG9cDKfwasFYixkK8JBVmKa-tw-sgTq6E3VlUw4_4`،
  تاب «قرارات محتاجة من محمد»، بندين ٣٧ و٣٨): دلوقتي الإجباري لوحده = ٨٠٪ عربية / ٨٥٪ سواق / ٩٠٪ شركة،
  والشاشة بتعرض «٨٠٪» و«الناقص: —» في نفس السطر. **لو القرار إن الإجباري = ١٠٠٪: التغيير سطر واحد في
  `compute` (المقام = `maxReq` بس) + تظبيط توقعات ٨٠/٨٥/٩٠ في `test/docscore.test.js`.**
  وحدود الشارة (٥٠/٨٠/١٠٠) مرتبطة بنفس القرار.
- **`test/uj-sc-06.test.cjs` بيفشل هنا** (`VL.ensure` و`VL.recent` مش موجودين في `viewlog.js`، و`/api/actlog`
  بيرجع 500). ده مش من شغل الفرع ده — التيست بيتوقع نسخة `viewlog` أحدث من اللي على الفرع.

## 2026-12-22 — مستودع المستندات + نطاق توكن الوكلاء + أكواد العميل

**اتغيّر في `documents.js` و`public/documents.js` و`docscore.js` — كله على الفرع، مفيش نشر:**

- **`query(u, params, onlySections)`**: نطاق توكن الوكيل بقى بيدخل جوه الاستعلام نفسه. قبل كده
  `agentRoute` كان بيتنفذ بمستخدم أدمن مصطنع، فالصفوف كانت بتتفلتر بعده لكن **`total_size` و`favorites`
  و`tags`** كانت بتتحسب على كل المستودع — توكن `shipment_photos` كان بياخد أسماء وسوم من `contracts`.
- **الترقيم بقى بعد الفلترة**: `LIMIT/OFFSET` جوه نفس الاستعلام المفلتر، و`total` = عدد المطابق الحقيقي.
  قبل كده الصفحة كانت بتطلع ناقصة والمستندات اللي بعد الحد كانت بتختفي من العميل.
  **`total` غيّر معناه** — أي كود جديد بيقارن `rows.length` بـ`total` لازم يتظبط.
- **ترتيب حاسم**: `name` بياخد `d.id ASC` و`size` بياخد `d.id DESC`. الترقيم بلا ترتيب حاسم بيخلي
  الصفوف تكرر أو تضيع بين الصفحات. **الضمانة في الكود، والتيست بيحمي الصفوف مش كسر التعادل.**
- **الرفع**: `?section=` بقى يتقرا زي الهيدر `x-doc-section` (الهيدر له الأولوية).
- **الواجهة**: «المزيد» آخر القائمة + عدّاد «١٢٠ من ١٣٧» (بالكلام مش شرطة مائلة — الشرطة بتتقرا معكوسة
  في العربي). الزرار بيختفي لما مفيش باقي.
- **أكواد العميل في `docscore/client`**: `missing_codes[]` جانب `missing[]`، و`note_code`/`note_params`
  جانب `note`. الأكواد: `insurance` · `truck_licence` · `ownership` · `photos` · `gps` · `trailer_licence` ·
  `national_id` · `driver_licence` · `face` · `driver_licence_exp` · `criminal` · `medical` ·
  `commercial_reg` · `tax` · `id` · `contract` · `bank_letter`.
  **`photos` مش `truck_photos`** — التطبيق لازم ياخد باله.
- **ردود الستاف لسه بترجع نصوص عربية جاهزة** (`gate_ar` · `badge_ar` · `entity_ar` · `why` · `by_doc[].doc` ·
  `label`). مش مشكلة والشاشة عربي بس؛ هتبقى مشكلة لو اتحولت إنجليزي.

**الدليل:** `test/uj-docs-token-scope.test.js` ٢٩ ✓ · `test/uj-docs-paging.test.js` ٦١ ✓ ·
`docscore.test.js` ٧٢ ✓ · `docscore-badges` ٣٦ ✓ · `wp27-partners` ٩٦ ✓ · `uj-docviewer` ٣١ ✓.
**كلها بينادي الموديول مباشرة (مفيش loopback) — `test/documents.test.js` القديم لسه بيتخطى على الاستضافة.**
