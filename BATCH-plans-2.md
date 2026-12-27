# دفعة plans-2 — ١٣ بند. خمسة مقيسين، ثمانية مش مقيسين

رأس القياس: `6466f44b3505e01e5659572d5316cfa2eadb6639` = نفس sha اللايف على برود (`https://dashboard.diziel.app/api/version`).
الأمر لكل صف: `cd /workspace/repo && DZ_ENVGUARD_CI=1 node test/<الملف>`.

**قطبية التيستات في الدفعة دي:** كلها بتثبت **العيب**، يعني `✓` = العيب موجود ومقيس على برود/الأساس. الإصلاح لكل الخمسة **مش موجود في الريبو**، فالحالة «مفتوح — متقاس» ومحتاج كود.

| البند | الإصلاح | الأب | ملف التيست | sha256 | على `6466f44b` | الحالة |
|---|---|---|---|---|---|---|
| PROD-HEALTH-DEGRADED | مش موجود | `6466f44b` | `test/prod-health-degraded.test.cjs` | `3f92f783072f091e4b0110bb49948eeca0556481dc360f89da5e92255d9fb78f` | ✓ `ok=4 bad=0` — برود بيرد `status=degraded` وأسبابه `["quota:warn","orphans:warn:4/4","alerts:warn","gl_orphans:12"]` | مفتوح — متقاس |
| I18N-TESTS-RED-ON-BASE | مش موجود | `6466f44b` | `test/i18n-tests-red-on-base.test.cjs` | `d3d17446866beb409531ab48145cb8fe93928fc8f7829d4783bc2222155ec4af` | ✓ `ok=1 bad=0` — ٤ ملفات ترجمة حمراء: `i18n-visible-strings` (exit 1) · `uj-38-i18n4-names` (exit 1) · `uj-45-i18n2-ui-en` (exit 1) · `uj-i18n-5-sharp` (سطر ✗) | مفتوح — متقاس |
| WB-03-06-TEL-LINKS-EXIST | مش موجود | `6466f44b` | `test/wb-03-06-tel-links.test.cjs` | `2367ae63238d58b057f6be73c020716f42a39102b190f5c50593e73ca373453e` | ✓ `ok=1 bad=0` — صفر روابط `tel:` على `diziel.com/ar/` و`diziel.com/ar/quote/` (و`diziel.app` بيحوّل ٣٠١ لـ`diziel.com`) | مفتوح — متقاس |
| PROD-NOT-DEPLOYED-FROM-RELEASE | مش موجود | `6466f44b` | `test/prod-not-deployed-from-release.test.cjs` | `0ce92f87a9a3f605122c27ebabb3ffda5dd164357b36eb7adb2d9e7799d650dd` | ✓ `ok=3 bad=0` — الـsha اللايف على ١٢ فرع، مفيش واحد فيهم فرع إطلاق (فروع الإطلاق كلها تحت `archive/`)، و`DEPLOYED.md:71` بيقول الفرع الافتراضي للنشر `release` | مفتوح — متقاس |
| PROD-BRANCH-UNDOCUMENTED | مش موجود | `6466f44b` | `test/prod-branch-undocumented.test.cjs` | `5fea65e3bb2fcb04c693b4a36295d8c5812dcca9051ec6d9b04526ecdd3e3137` | ✓ `ok=2 bad=0` — `origin/HEAD` = `prod-live-20261217`، والاسم ده مش موجود في أي ملف `.md` في الجذر | مفتوح — متقاس |

## مش مقيسين في الرن ده (٨)

`UJ-ROLES-ALLOWS` · `UJ-VR-04` · `ACCT-DELETE-LEAVES-USER` · `BACKUP-NOT-OFF-SERVER` · `MONITOR-TG-TOKEN-MISSING` · `TG-08` · `GOOGLE-LOGIN-BROKEN-PROD` · `PROD-STATIC-BYPASS-SW-INDEX`

السبب: وقت الرن خلص بعد الخمسة. المتاح عن `GOOGLE-LOGIN-BROKEN-PROD` لحد دلوقتي: `GET /api/auth/google` و`/api/google/start` و`/api/login/google` على برود بيرجّعوا ٤٠١ «سجّل الدخول» من غير جلسة، و`/auth/google` = ٤٠٤ — ده مش كفاية لإثبات إن الدخول بجوجل مكسور، محتاج تتبع مسار الدخول من الواجهة.

## تحديث ٢٧ ديسمبر ٨:٤٢ ص — تحقق من الفيكستشرات

- الخمسة كلهم مش بيعتمدوا على أي فيكستشر: مفيش `D.insert` في أي ملف منهم (القياس على برود الحقيقي وعلى git، مش على قاعدة الهارنس).
- `PROD-BRANCH-UNDOCUMENTED` اتصلح: كان بيدوّر في كل ملفات `.md` في الجذر، فملف تقرير الدفعة نفسه (`BATCH-plans-2.md`) فيه اسم الفرع فبقى بيقيس نفسه. بقى يدوّر في مستندات النشر بس: `DEPLOY.md` · `DEPLOYED.md` · `DEPLOY-NOTES.md` · `README.md` · `CLAUDE.md` · `RULES.md` · `CONTRIBUTING.md` · `NOTES.md`. النتيجة زي ما هي: `DOCS_MENTIONING []` و`COUNTER ok=2 bad=0`.
- إعادة التشغيل بعد التعديل: HEALTH `ok=4` · I18N `ok=1` · TEL `ok=1` · NOT-DEPLOYED-FROM-RELEASE `ok=3` · BRANCH-UNDOCUMENTED `ok=2`. كلهم `bad=0`.

## الإضافة — ACCT-DELETE-LEAVES-USER (٢٧ ديسمبر ٨:٤٨ ص)

`test/acct-delete-leaves-user.test.cjs` · sha256 `73b644f3de5683287522603c5dc170111462754ff4cee3d2b0add4d1866a8cd2`
الأمر: `cd /workspace/repo && DZ_ENVGUARD_CI=1 node test/acct-delete-leaves-user.test.cjs`

الفيكستشر: طرف `CD-AD1` + مستخدم عميل مربوط بيه + موافقتين من حسابين أدمن مختلفين + طلب حذف مستحق، ثم `POST /api/account-deletion/execute` بحساب أدمن. كل إدخال فيكستشر بـSQL مباشر ومتحقق بالقراءة (`SELECT COUNT(*)` = ١) قبل التنفيذ.

**النتيجة على `6466f44b`: `COUNTER ok=8 bad=0`.** اللي بيحصل فعلًا بعد التنفيذ:
- الطلب بقى `status=منفذ` وفيه `executed_at`.
- صف المستخدم **بيفضل موجود** في `users` لكن متجهّل: `username=deleted-1` · `name=[محذوف CD-AD1]` · `email=null` · `party=null` · `active=0`.

**نفس النتيجة بالحرف على فرع الإصلاح `instinct/acct-delete-leaves-user-1226` (`6dad1f90`): `ok=8 bad=0`.**

يعني التيست بينجح على الاتنين: العيب اللي في اسم البند («الحذف بيسيب المستخدم») صح حرفيًا — الصف مش بيتمسح — لكن بيانات المستخدم الشخصية بتتفكّ والحساب بيتقفل. قرار إن ده كفاية ولا لازم الصف يتمسح: لمحمد/كلود، مش ليا.

## الإضافة ٢ — MONITOR-TG-TOKEN-MISSING (مقيس على برود)

`test/monitor-tg-token-missing.test.cjs` · الأمر `DZ_ENVGUARD_CI=1 node test/monitor-tg-token-missing.test.cjs`
على `6466f44b`: `COUNTER ok=3 bad=0`. `https://dashboard.diziel.app/api/health` بيرجّع `reasons` فيها `alerts:warn` — يعني نقص توكن تنبيهات المراقبة بيّن على الصحة، مش صامت. التيست بينجح على الأب، فالبند متغطي على الرأس.

## UJ-ROLES-ALLOWS — مش متقاس (فشل الهارنس مش فشل البند)

`test/uj-roles-allows-installment.test.cjs` · على `6466f44b`: `POST /api/offers/ORD-RL-1/installment-decision` بحساب أدمن بيرد **٥٠٠**. السبب المقاس من رد الخطأ: العمود `installment_decision` مش موجود في جدول `offers` في قاعدة الهارنس. `roles.allows` موجودة فعلًا في `roles.js:108`، فالعيب اللي في اسم البند (دالة ناقصة ترمي TypeError) مش موجود على الرأس. محتاج قياس على قاعدة فيها العمود.

## مش مقيسين — السبب

- `UJ-VR-04` (توثيق رقم الموبايل — `public/app.js:14412` و`:14452`): بند واجهة، ومحتاج إثبات يدوي على برود بصورة أو تيست بيمرّ بدورة OTP كاملة.
- `TG-08` (إثبات وصول كل نوع تنبيه على برود — `ops/proofs-ops-items.md:6`): محتاج إرسال تنبيه حقيقي لغرفة التحكم ومشاهدة الوصول؛ مش تيست محلي.
- `GOOGLE-LOGIN-BROKEN-PROD`: `google_client_id` متسجل على برود (`46778932944-…apps.googleusercontent.com`)، و`POST /api/google` و`POST /api/login/google` بكريدنال وهمي بيرجّعوا ٤٠٣ «طلب غير صالح» (سلوك متوقع لكريدنشال غلط). إثبات الكسر محتاج توكن جوجل حقيقي.

## UJ-ROLES-ALLOWS — مقيس باتجاهين (بعد إضافة الأعمدة الناقصة للفيكستشر)

`test/uj-roles-allows-installment.test.cjs` · sha256 `9e6433765b033bb933de95cba3c4166f09fc340e91c3792b24914e987f61bcf2`
الأمر: `cd /workspace/repo && DZ_ENVGUARD_CI=1 node test/uj-roles-allows-installment.test.cjs`

الهارنس كان بيرد ٥٠٠ لأن تلات أعمدة ناقصة في جدول `offers` في قاعدة الهارنس (`installment_decision` · `installment_decided_by` · `installment_decided_at`) — `schema.sql` بيعرّفها في كتلة JSON مش DDL. الفيكستشر بيضيفهم بـ`ALTER TABLE` مباشر ويتحقق من `pragma_table_info` قبل الفحص.

النتيجة على `6466f44b`: `COUNTER ok=8 bad=0`:
- حساب `admin`: `POST /api/offers/ORD-RL-1/installment-decision` = ٢٠٠، والقرار «موافق» اتسجل، وسطر تدقيق `installment_decision` موجود.
- حساب `ops`: نفس الراوت على طلب تاني = ٤٠٣ «غير مسموح لك بهذه العملية».
- `roles.allows` موجودة في `roles.js:108`، فالعيب اللي في اسم البند مش موجود على الرأس. البند متغطي على الرأس ومحتاج فرع الأب `b0d9f899` (فيه `R.allows is not a function` حسب `TESTS-REPORT.md:222`) للاتجاهين الكاملين.

## UJ-VR-04 — مش متقاس (بند واجهة، ومفيش راوت بيثبت السلوك المطلوب لوحده)

اللي في الكود (`public/app.js:14412` و`:14452`):
- **شاشة السواق** (`pvDriverScreen`): بتظهر بدل رسالة الخطأ العامة لما `meta.user.pv_locked`؛ بتقرا الحالة من `GET /api/phone-verify/me`، وبتطلب كود بـ`POST /api/phone-verify/request`، وبتأكد بـ`POST /api/phone-verify/confirm` بكود ٦ أرقام (أي طول غير ٦ بيترفض قبل الإرسال)، وبعد النجاح بتعمل `boot()` وتدخل التطبيق.
- **شاشة الموظف** (`pagePhoneVerify`): قايمة من `GET /api/phone-verify/queue`، وتوليد كود بـ`POST /api/phone-verify/generate`، وإرسال على واتساب بنص جاهز، وتسجيل `POST /api/phone-verify/sent`.
- حالات الشاشة: `none` · `requested` · `ready` · `expired` · `verified`.
الحكم: السلوك موصوف في الكود لكن إثباته محتاج دورة OTP كاملة على برود (موظف يولّد كود + سواق يكتبه) — مش راوت واحد بيثبته.

## TG-08 — مش متقاس (إثبات تشغيلي على برود)

`ops/proofs-ops-items.md:6` بيقول الإثبات إرسال تنبيه حقيقي لكل نوع على برود ومشاهدة الوصول في غرفة التحكم. ده مش تيست محلي.

## GOOGLE-LOGIN-BROKEN-PROD — مش متقاس (محتاج توكن جوجل حقيقي)

- `google_client_id` متسجل على برود: `https://dashboard.diziel.app/api/public` بيرجّعه (`46778932944-…apps.googleusercontent.com`).
- كل مسارات `/api/google*` بترد ٤٠١ «سجّل الدخول» من غير جلسة، وده مش دليل كسر: التدفق في الكود هو Google Identity في المتصفح ثم `POST /api/google` بالكريدنشال (`onboard.js:248`)، مش راوت redirect.
- `POST /api/google` و`POST /api/login/google` بكريدنشال وهمي = ٤٠٣ «طلب غير صالح»، وده المتوقع لكريدنشال غلط.
- إثبات الكسر أو سلامته محتاج توكن جوجل حقيقي (أو مقارنة `redirect_uri` لو الراوت بيبني redirect، وهو مش بيبني).

## UJ-ROLES-ALLOWS — الاتجاهين الكاملين (٢٧ ديسمبر ٨:٥٨ ص)

| الجانب | النتيجة | التفصيل |
|---|---|---|
| الأب `b0d9f899` | ✗ `COUNTER ok=6 bad=3` | `POST /api/offers/…/installment-decision` = **٥٠٠** بحساب admin وبحساب ops. سطر الخطأ في اللوج: `[api500] TypeError: require(...).allows is not a function` (اتكرر مرتين). وسطر التدقيق صفر. |
| الإصلاح `6466f44b` | ✓ `COUNTER ok=8 bad=0` | admin = ٢٠٠ والقرار «موافق» اتسجل وسطر تدقيق موجود؛ ops = ٤٠٣ «غير مسموح لك بهذه العملية». |

التيست: `test/uj-roles-allows-installment.test.cjs` · sha256 `9e6433765b033bb933de95cba3c4166f09fc340e91c3792b24914e987f61bcf2`
الأمر: `cd /workspace/repo && DZ_ENVGUARD_CI=1 node test/uj-roles-allows-installment.test.cjs`
ملاحظة: على الأب `b0d9f899` الهارنس المساعد (`test/_named.js` و`test/_evharness.js`) مش موجود في الشجرة (اتضاف ٢٥ ديسمبر)، فاتنسخ من الرأس كملفات تشغيل بس؛ الكود المقيس كود الأب.

## DOCSGATE-CATCH-OPENS-GATE — مقيس (البوابة بتقفل لما الفحص يقع)

`test/docsgate-catch-opens-gate.test.cjs` · sha256 `7606b293618e8252284efb14e896739d92089ec54c53d731457eabbe50190c26`
الأمر: `cd /workspace/repo && DZ_ENVGUARD_CI=1 node test/docsgate-catch-opens-gate.test.cjs`

على `6466f44b`: `COUNTER ok=6 bad=0`.
- `gateStrict('trucks','TR-GATE-1', impl)` بفحص بيرمي: بيرمي استثناء `status=400` و`code=DOCGATE_ERROR` ورسالته «تعذر حساب توثيق العربية … الإسناد متوقف»، مش بيرجع بصمت.
- سطر تدقيق `docgate_error` اتكتب (`AUDIT_ROWS 1`).
- الفحص الناجح بيرجع نتيجته زي ما هي، والكود الفاضي بيرجع `null` من غير ما ينادي الفحص.

يعني على الرأس البوابة fail-closed. الجانب التاني (الأب) موثق في الشيت إنه وقع من دالة ناقصة مش من السلوك، فالتيست ده بيقيس جانب الرأس بس.

## API-GUARD-BLIND — مقيس باتجاهين (حارس `probe.js`)

`test/api-guard-blind.test.cjs` · sha256 `6da1b562d897af14e2777aac40cfbe5b39d654d5d364d1f4efbdb7ab503eb5cc`
الأمر: `cd /workspace/repo && DZ_ENVGUARD_CI=1 node test/api-guard-blind.test.cjs`

`probe.run` بيتنادى بـ`fetch` محقون (مفيش شبكة) وثلاث ردود: `/api/health` = ٢٠٠ سليم، `/` = ٢٠٠ HTML، و`/api/meta` مرة ٤٠١ ومرة ٢٠٠ ببيانات مستخدم.
على `6466f44b`: `COUNTER ok=3 bad=0`:
- `/api/meta` = ٤٠١ ⇒ `http_api_guard.ok = true` (المسار محمي وبيدافع عن نفسه).
- `/api/meta` = ٢٠٠ ببيانات من غير جلسة ⇒ `http_api_guard.ok = false` (تسريب محتمل).
اتجاهين على نفس الفحص، مش نص.
