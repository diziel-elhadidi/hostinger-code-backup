# بنود مفتوحة معروفة — فرع `release-merge-1225-final`

## ١) البوابات كانت بتعدّي في السكوت — استثناء مش متصدّر (`52598ccc`)

`warngate.js` كان فيه `flag()` و`norm()` معرّفين في الملف ومش في `module.exports`، و`bol.js:663` و`insure.js:102`
بينادوا `require('./warngate').flag(...)` و`paygate` بينادي `norm(...)`.
كل نداء كان بيرمي `TypeError` وبيقع على `catch` اللي بيرجّع الافتراضي ⇒ **بوابات كانت بتعدّي في السكوت**.
اتصلح في `52598ccc` بتصدير الاتنين. الفحص `scripts/assert-warngate.sh` بيتأكد تشغيليًا إن كل بوابة مش `warn_only` = `block`.

**الجملة اللي لازم تتقال في أي تقرير نشر:** «البوابات كانت بتعدّي في السكوت بسبب استثناء مش متصدّر».

## ٢) `insure_policy_gate` مابقاش بيلغي منع التحميل (قرار محمد ٢٥ ديسمبر ٩:٠١ م)

من غير رقم وثيقة تأمين الناقل مفيش تحميل، حتى لو المفتاح `off`. الاستثناء على النقلة نفسها بس:
`bol_override` + سبب متسجّل + مصرّح له (`bol.js:1311-1323`، وبيتسجل في التدقيق).
المفتاح مابقاش بيلغي المنع، ونص التقرير في `insure-policy-report.js` بقى بيقول ده صريح.

## ٣) `accountant-6a` — وضع `warn` بيحذّر ومش بيسجّل

`axleload.js:205` و`:227`: مسار `opts.warn` بيرجّع `would_block: true` **قبل** ما ينادي `warngate.log()`،
فمفيش صف بيتكتب في `dz_axleload_warn`. **ده عيب في الكود مش في التيست** — التيست `instinct-audit-20261221`
بيقرا `-1` (الجدول مش موجود) والسبب مختلف تمامًا. مستني قرار محمد: وضع التحذير لازم يسجل صف؟

## ٤) `hazmat.js` — دخل الدمج مع `staff-path-1225` (`29705c7c` من `a5cfe462`)

الملف **مش على برود** (`git cat-file -e 1f53202d:hazmat.js` = غير موجود).
فرع دمج بيضيف بوابة بترفض صنف كامل من البضاعة (المواد الخطرة) = **تغيير سلوك عميل، مش إصلاح داخلي**.
قرار منتج مستني كلمة محمد. مفيش لمس للملف لحد ما يقرر.

## ٥) `client-path-1225` — محتاج جولة مخصّصة

٤٣ كوميت · ٦١ ملف · ٩ ملفات متعارضة. محاولة آلية كسرت حاجات:
- `uj-maint-01-route`: `ReferenceError: accountsDue is not defined` — دالة اتشالت مع hunk متعارض.
- `portal-calc-unit-map` و`portal-payment-no-idempotency`: ٥٠٠ داخلي.
- `journal-invoice-balanced`: `{"subtotal":10300,"vat":0,"total":10300}` — الضريبة صفر.
- الـ١٢ المشتركين نزلوا 9/12.
الدمج **اتلغى** والشجرة على `52598ccc`. المطلوب: حل hunk بحunk مع `node --check` بعد كل ملف،
وتشغيل تيستات الفرع قبل الكوميت. متتحفظش أي تعريف (دالة/كونست) جوه hunk متعارض بدون نقلها.

## ٦) درس: تعريف جوه hunk متعارض بيتحفظ بصمت

دالة/كونست معرّف جوه hunk متعارض بيتحفظ مع الجانب اللي بياخد الـhunk التاني ⇒ **`ReferenceError` وقت التشغيل مش وقت الـsyntax**.
`node --check` مش بيمسكها. حصلت مرتين: `collisionAlert` (proof-builds-batch2) و`accountsDue` (client-path).
**الحل:** بعد كل حل تعارض، امسح الملف بـ`grep -n "^function\|^const .*=" ` وقارن الأسماء المعرّفة قبل وبعد، وشغّل تيست واحد على الأقل بيلمس الملف.

## ٧) `accountant-6a` — معتمدة على فرع B

قرار محمد ٩:٠٤ م: وضع `warn` لازم يسجّل صف في `dz_axleload_warn` (و`axleweigh` في جدولها).
الإصلاح على **فرع وكيل B** (`axleload.js:205,227` — نداء `WG.log` قبل الـreturn).
**`accountant-6a` معتمدة على `AXLE-WEIGH-WARN-TABLE` من فرع B** — تتدمج بعده، ومفيش إصلاح من عندنا (ملف واحد، مالك واحد).

## ٨) القاموس: ٥ مفاتيح بترجمتين إنجليزيتين (محتاجة قرار)

`node scripts/i18n-build.js` بيبلّغ ٥ تعارضات — نفس المفتاح له ترجمتان في المصادر، والتوليد بيحتفظ بواحدة ويسقط التانية.
الفرق في كلهم إملائي/صياغي (British vs American + organisation vs company) مش معنوي:

| المفتاح | اللي اتساب (kept) | اللي اتسقط (dropped) |
|---|---|---|
| `ui.9360` | Your account has no permission to request transport. Contact your organisation's authorised person. | Your account cannot request transport. Contact the authorized person at your company. |
| `ui.9368` | Your account cannot manage the fleet. Contact the authorised person in your company. | Your account cannot manage the fleet. Contact the authorized person at your company. |
| `ui.9359` | Your account has no permission to approve trucks. Contact your organisation's authorised person. | Your account cannot approve trucks. Contact the authorized person at your company. |
| `ui.9358` | Your account has no permission to add trucks or drivers. Contact your organisation's authorised person. | Your account cannot add trucks or drivers. Contact the authorized person at your company. |
| `ui.80115` | This number already has an account. Sign in, and if you forgot the password contact us. | This number already has an account. Sign in, and if you forgot your password contact us. |

**محتاج قرار:** أي صياغة هي المعتمدة (بريطاني/أمريكي، وorganisation ولا company)، ويتشال المصدر التاني.

**عن الكوميت `fd873606`:** العدّادين اتغيّروا `total 18285→18284` · `ui 15919→15918`، و**مفيش مفتاح اتشال ولا اتضاف** — قارنت مجموع المفاتيح قبل وبعد: `gone: []` · `added: []`. العدّاد القديم كان متأخر بواحد.

## حلّ hunk بالتصدير من غير التعريف = كسر عند التحميل (٢٥ ديسمبر ٢٠٢٦)
`backuparchive.js` دخل النشرة بتصدير `sourceManifest` **بدون تعريف**. الفرع اللي جابه (`proof-builds-batch2` · `d5d32bd6`) كان معرّفه في سطر ٣٩ ومستخدمه في `build()`، والدمج خد سطر `module.exports` وسطّر الكومنت «اتحاد: … + …» وساب الجسم.
**الأثر:** `require('./backuparchive')` بيرمي `ReferenceError` عند التحميل ⇒ مسار النسخ الاحتياطي كله واقف، مش تيست أحمر.
**القاعدة:** أي تعارض في ملف فيه `module.exports` — **افتح التعريف قبل التصدير**. وبعد حل أي hunk فيه تصدير: `node -e "require('./<file>')"` لازم يعدّي.
**اتصلح في** `d9011c9e`.

## ٧) `STAGING-GATE-XFF-SPOOFABLE` — بوابة التيست بتاخد IP من ترويسة العميل (١ يناير ٢٠٢٧)

`_sgIp()` في `server.js` بياخد **آخر** قيمة في `X-Forwarded-For` وهي جاية من العميل نفسه (هوستنجر ما بتضيفش IP الحقيقي بعدها).
يعني أي حد بيعرف IP مسموح بيعدّي بوابة التيست بترويسة `X-Forwarded-For: <IP مسموح>` — اتجرّب ونجح.
**الأثر: تيست بس.** برود مالوش علاقة (`_sgIsTestEnv()` بيرجّع `ok` قبل أي فحص IP).
**القرار (main، ١ يناير):** يتسجّل وميتصلحش دلوقتي — البوابة على تيست **حاجز شكلي مش حد أمني**.
الإصلاح لما نيجي ننشر: البوابة تقرا آخر عنوان **مضاف من البروكسي** (أو `req.socket.remoteAddress` بس) مش اللي العميل يبعته.

## ٨) `STAGING-GATE-HTML-BYPASSES` — صفحات HTML بترجّع ٢٠٠ والبواية مقفولة (١ يناير ٢٠٢٧)

`GET /driver/` (وغيرها من صفحات الويب) بترجّع **٢٠٠** حتى والبواية مقفولة، لأن الشل HTML بيتقدّم قبل فحص الجلسة/البوابة.
اللي بيتقفل فعلًا هي **مسارات الـAPI** — فالصفحة بتفتح والمستخدم بيشوف «البيئة دي مقفولة» جوه الشاشة.
**الفحص الصح لأي حد بيتأكد إن التيست مفتوح:** `GET /api/version` أو `GET /api/me` — مش `/driver/`.
**الأثر:** لبس تشخيصي (اتقفلت ولا لأ؟) مش ثغرة بيانات — البيانات كلها من الـAPI المقفول.
