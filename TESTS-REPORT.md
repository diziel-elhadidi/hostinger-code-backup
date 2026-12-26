# TESTS-REPORT — تيستات باسم البنود (فرع claude/named-tests-1225)

متفرّع من `release-merge-1225` @ `df144659`. شغلي ملفات تيست وتقرير بس، من غير أي لمس لبرود أو سيرفر. على الفرع كمان كوميت `4a56023e` من instinct (كود منتج: التحصيل وبوابة الائتمان) ومدموج.

## الخلاصة

- البنود المطلوبة (تبويب «تيستات مطلوبة» 86 + قايمة الـ١٠١ + `UJ-ACC-08` و`UJ-MT-02`، من غير تكرار): **120**.
- ليها تيست باسم البند يفشل على الأب ويعدّي على الإصلاح وعلى HEAD: **102**.
- ليها تيست موجود على instinct: **6**.
- **محتاج بناء أو قرار: 6** (3 بتيست بيفشل على HEAD و3 من غير تيست).
- تيست بيعدّي على HEAD من غير أب يفشل (مش محسوب دليل): **3**.
- من غير تيست لأسباب تانية: **3**.
- ملفات التيست اللي بتفشل على HEAD هي الـ3 بتوع «محتاج بناء/قرار» بس.
- **27 منها بتفشل على `1f53202d`** (متعلّمة ❌)، يعني إصلاحها في الفرع ومش في الكوميت ده.
- **35** منها غلاف `_wrap.js` حوالين تيست موجود (بيشغّله ويطلّع سطوره بكود البند). بعض التيستات دي فحص على نص المصدر مش سلوك.
- **6** سطر فشلها على الأب «دالة أو ملف ناقص» مش نتيجة سلوك، فدليلها أضعف (متعلّمة ⚠️).

## تيستات موجودة على فروع instinct (سجّلتها وماكتبتش غيرها)

اتشغّلت بملف الفرع على الأب (خرج بكود ١) وعلى الإصلاح (كود ٠). الملفات **مش منسوخة** على فرعي (ماعدا `i18n-visible-strings.test.js` الموجود أصلًا).

### BANK-ACCOUNT-ADD-FORM-MISSING
- التيست: `test/bank-account-add-form.test.js` على `instinct/accountant-6a`
- الأب `82e6c457` ← فشل: `✗ BANK-FORM: الفورم مضاف في شاشة المطابقة البنكية`
- الإصلاح `f85468b2` ← نجح
- الإصلاح **مش مدموج** هنا؛ التيست بيفشل على release-merge (df144659) وعلى 1f53202d.

### UNSET-APPROVAL-DEFAULTS-TO-APPROVED
- التيست: `test/unset-approval-not-auto-approved.test.js` على `instinct/accountant-6a`
- الأب `2d92a8a5` ← فشل: `✗ UNSET-APPROVAL: كل D.insert لعرض/نقلة بيكتب approval وقت الإنشاء`
- الإصلاح `022fb4b5` ← نجح
- الإصلاح **مش مدموج**؛ بيفشل على release-merge وعلى 1f53202d. الفحص على نص المصدر.

### I18N-VISIBLE-STRINGS-513
- التيست: `test/i18n-visible-strings.test.js` على `instinct/accountant-6a`
- الأب `5cb92cf4` ← فشل: `✗ سكربت البوابة موجود (scripts/i18n-visible-strings.js)`
- الإصلاح `2ea63452` ← نجح
- الإصلاح مدموج، بس **البوابة حمرا على HEAD**: نسخة التيست اللي في الفرع فيها FAIL 2 (نصوص ظاهرة جديدة من غير ترجمة). فشل الأب ملف ناقص ⚠️.

### UJ-MONEY-01
- التيست: `test/uj-money-01-client-credit-source.test.js` على `instinct/client-path-1225`
- الأب `87e53925` ← فشل: `✗ UJ-MONEY-01: الرصيد الدائن المتاح على الطرف من client_credits = ٣٠٠`
- الإصلاح `fdedec5e` ← نجح
- الإصلاح **مش مدموج**؛ بيفشل على release-merge وعلى 1f53202d.

### UJ-PAY-04-1
- التيست: `test/uj-pay-04-1-physical-holder-required.test.js` على `instinct/client-path-1225`
- الأب `ebaa5b6e` ← فشل: `x UJ-PAY-04-1: مستند ورقي من غير اسم المسؤول → مرفوض`
- الإصلاح `5ee3a971` ← نجح
- الإصلاح **مش مدموج**؛ بيفشل على release-merge وعلى 1f53202d.

### PORTAL-PAYMENT-NO-IDEMPOTENCY
- التيست: `test/portal-payment-no-idempotency.test.js` على `instinct/client-path-1225`
- الأب `51befe5e` ← فشل: `✗ PORTAL-PAYMENT-NO-IDEMPOTENCY: الإعادة ٢٠٠ مش ٤٠٩ :: 409`
- الإصلاح `26b727a8` ← نجح
- الإصلاح مدموج وبيعدّي على release-merge.

تيستات instinct تانية مش دليل (بتعدّي على الأب): `uj-empty-invoice-no-ledger.test.js` · `uj-maint-01-sharp/route.test.js` · `uj-money-02-*.test.js`. و`empty-client-class-skips-deposit-code.test.js` بيفشل حتى على إصلاحه (متوقع إن المقاول معفي)، فكتبت تيست تاني.

## انتبه قبل الدمج

- `test/run-all.js` بيلم أي `*.test.cjs` فهيشغّل الملفات دي. `run-all.js` نفسه ماشتغلش هنا (بيكتب قفل في `/home/u203575446/...`)، فكل تيست اتشغّل لوحده بـ`node`.
- `npm ci` بيقع لأن `package-lock.json` مش متزامن مع `package.json`؛ المكتبات اتنصبت برّه الريبو.
- التيستين القدام `dead-export-offer-alert` و`collect-guard-fail-closed` اتحدّثوا على السلوك الحالي وبيعدّوا.

## طريقة التحقق

لكل بند: نسخة منفصلة على الأب (`fix^1`) وعلى كوميت الإصلاح، وبيتنسخ فيها ملف التيست ومساعداته. كوميتات إصلاح كتير مش مكتوب فيها الكود، فاتحددت بالبحث في التاريخ (أول كوميت بيعدّي والأب بيفشل).

## البنود

### COLLECT-BLOCKREASON-MISSING
- التيست: `test/collect-blockreason-missing.named.test.cjs`
- الأب `936575ab` ← فشل: `✗ x COLLECT-BLOCKREASON-MISSING: حفظ طلب لعميل متأخر بيترفض «موقوف عن الطلبات الجديدة» — 200 {"ok":true,"changed":["cargo","currency"]}`
- الإصلاح `4a56023e` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: كان «محتاج بناء» (البلوك متعشّش جوه `if (e === 'ledger')`)، وinstinct بناه على نفس الفرع في `4a56023e`.

### COLLECT-SWEEP-NEVER-RAN
- التيست: `test/collect-sweep-never-ran.named.test.cjs`
- الأب `fabe3f33` ← فشل: `✗ x COLLECT-SWEEP-NEVER-RAN: بعد نداء الإقلاع فيه سجل تشغيل واحد للمسح في التدقيق — صفوف=0 · start=undefined`
- الإصلاح `ad6027b0` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### CREDIT-GATE-IS-DOC-NOT-GATE
- التيست: `test/credit-gate-is-doc-not-gate.named.test.cjs`
- الأب `77454226` ← فشل: `✗ x CREDIT-GATE-IS-DOC-NOT-GATE: طلب آجل ٦٠٠٠ على حد ٥٠٠٠ بيترفض «الحد الائتماني» — 200 {"code":"ORD-2026-000001"}`
- الإصلاح `bb2961e5` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: التيست بيشغّل `CREDIT_GATE_MODE=block`. **الافتراضي دلوقتي `warn` (بيسجل بس)**. وكمان **تعديل سعر طلب موجود فوق الحد بيعدّي حتى في وضع المنع** (جرّبته: PUT من ٥٩٠٠ لـ٦٠٠٠ على حد ٥٠٠٠ رجع ٢٠٠): الجزء ده **محتاج بناء**.

### CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION
- التيست: `test/custody-cap-blocks-before-collection.named.test.cjs` (غلاف على `test/custody-cap-blocks-before-collection.test.js`)
- الأب `b07fe179` ← فشل: `✗ x CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: الاستثناء بيتسجل في التدقيق (مش صامت)`
- الإصلاح `6d71d589` ← نجح: 19 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### CUSTODY-FLOW-BLOCKS-TRIP
- التيست: `test/custody-flow-blocks-trip.named.test.cjs` (غلاف على `test/uj-exp-01-7-move-gate-after-mode-change.test.js`)
- الأب `cd7c3f18` ← فشل: `✗ x CUSTODY-FLOW-BLOCKS-TRIP: إقرار العميل المسجّل لسه متحقق بعد تغيير الإعداد  [object Object]`
- الإصلاح `e7415252` ← نجح: 8 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### DRIVER-LINK-GOES-TO-DOWNLOAD
- التيست: `test/driver-link-goes-to-download.named.test.cjs` (غلاف على `test/driver-link-goes-to-download.test.js`)
- الأب `b3af0b57` ← فشل: `✗ x DRIVER-LINK-GOES-TO-DOWNLOAD: ‎/driver/ بيرد تحويل (مش صفحة تحميل) — {"status":301,"loc":"/download"}`
- الإصلاح `2d43580d` ← نجح: 11 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### HARDCODED-IS-TEST-FILTER-IN-9-PLACES
- التيست: `test/hardcoded-is-test-filter-in-9-places.named.test.cjs`
- الأب `3c7319b9` ← فشل: `✗ x HARDCODED-IS-TEST-FILTER-IN-9-PLACES: datagaps.js من غير فلتر إيد — سطور 51,52`
- الإصلاح `3b1890ca` ← نجح: 8 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### INFRA-BLOCKGATE-REQUIRE
- التيست: `test/infra-blockgate-require.named.test.cjs`
- الأب `53d2c414` ← فشل: `✗ x INFRA-BLOCKGATE-REQUIRE: سداد المورد قبل إثبات التسليم بيترفض — 400 {"error":"السداد هيعدّي مستحق المورد على النقلة OP-2026-001: المستحق 80، المسدد قبل الدفعة 0، الدفعة 100. راجع المبلغ مع المسؤول`
- الإصلاح `a0117c48` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: استخدمت `a0117c48` (الإصلاح الأصلي). `68e46b1e` إعادة إضافة بعد دمج، وأبوه التيست بيعدّي عليه.

### INVOICE-NOT-IN-LEDGER
- التيست: `test/invoice-not-in-ledger.named.test.cjs`
- الأب `65de2f28` ← فشل: `✗ x INVOICE-NOT-IN-LEDGER: قيد فاتورة العميل (١٠٠٠) موجود في الدفتر — قيود=0`
- الإصلاح `7bea46e6` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### MARKSFILTER-FORCE-TEST-NO-ENV-CHECK
- التيست: `test/marksfilter-force-test-no-env-check.named.test.cjs`
- الأب `2bc49c86` ← فشل: `✗ x MARKSFILTER-FORCE-TEST-NO-ENV-CHECK: الفلتر مقفول رغم المتغير — on=true`
- الإصلاح `5e1873cb` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### PAY-GATE-IN-WARN-MODE
- التيست: `test/pay-gate-in-warn-mode.named.test.cjs`
- الأب `36534f79` ← فشل: `✗ x PAY-GATE-IN-WARN-MODE: بوابة التحميل من غير إعداد = block — mode=warn`
- الإصلاح `cfde48ea` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: الإصلاح السلوكي `cfde48ea`. الكوميت `65658e0e` ضاف دليل بس.

### PAYREMIND-UTC-DAY
- التيست: `test/payremind-utc-day.named.test.cjs`
- الأب `ad6027b0` ← فشل: `✗ x PAYREMIND-UTC-DAY: مرجع التذكيرات = يوم القاهرة 2026-12-26 — 2026-12-25`
- الإصلاح `0adc9ff5` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### PERM-BY-ROLE-FULL
- التيست: `test/perm-by-role-full.named.test.cjs` (غلاف على `test/perm-by-role-full.test.js`)
- الأب `e88df7c3` ← فشل: `✗ x PERM-BY-ROLE-FULL: الإعداد شغّال — القراءة محجوبة (الدور الكامل مش في قايمة القراءة) :: 200`
- الإصلاح `df5c3e76` ← نجح: 14 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### PORTAL-FAKE-SALES-ROLE
- التيست: `test/portal-fake-sales-role.named.test.cjs`
- الأب `244599c0` ← فشل: `✗ x PORTAL-FAKE-SALES-ROLE: العميل عمل طلب نقل من البوابة — 400 {"error":"تاريخ العرض: مطلوب","error_en":"Something went wrong. Try again, and contact support if it keeps happening."}`
- الإصلاح `516a7a46` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: `e35a7380` صلّح الرول بس كسر إنشاء الطلب من البوابة («تاريخ العرض: مطلوب»)، واتصلّح في `516a7a46`. فحص الرول لوحده بيفشل على `e35a7380^` (الرولات=["sales"]) ويعدّي على `e35a7380`. الجدول تحت فيه الزوج اللي فيه التيست كله بيعدّي.

### TRIP-08
- التيست: `test/trip-08.named.test.cjs`
- الأب `5cb92cf4` ← فشل: `✗ x TRIP-08: توقيت مستقل: المرحلة ٨ مالهاش ساعة لحد ما تتسجل — 200 {"code":"OP-T1","names":{"1":"طلب","2":"مراجعة الطلب","3":"قبول","4":"إسناد العربية والسواق","5":"تحرك للتحميل","6":"في الطريق للتحمي`
- الإصلاح `eba2104b` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-ACC-08-FIN-CLOSE-NO-GATE
- التيست: `test/uj-acc-08-fin-close-no-gate.named.test.cjs`
- الأب `c2050f23` ← فشل: `✗ x UJ-ACC-08-FIN-CLOSE-NO-GATE: موظف التشغيل بيترفض ٤٠٣ على القفل المالي للنقلة — 400 {"error":"النقلة OP-2026-001 بعد تاريخ 2026-12-10: لا قفل مالي بدون إثبات تسليم (صورة، أو توقيع العميل، أو كود ٤ `
- الإصلاح `4982e9ca` ← نجح: 5 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: الأب المقترح `7cae7030` (أبو `f18b6d55`) مايقومش: ملفات `server.js` بينادي عليها مش متكومتة، فالفشل عليه «ملف ناقص» ومش دليل. وعلى `f18b6d55` نفسه دور التشغيل كان لسه يقدر يقفل النقلة ماليًا، واتمنع في `4982e9ca` (UJ-CLOSE-06-1، نفس إصلاح UJ-ACC-08). عشان كده الزوج هنا على `4982e9ca`. فحوص قفل الشهر بتعدّي على الاتنين. وكمان على `f18b6d55` قفل الإدارة للشهر كان بيرجع ٥٠٠ (`no such table: period_locks`).

### UJ-MONEY-02
- التيست: `test/uj-money-02.named.test.cjs`
- الأب `1e0f37ff` ← فشل: `✗ x UJ-MONEY-02: CREATE TABLE client_credits في ملف واحد — credits.js · invoices.js`
- الإصلاح `43b38cdb` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: فحص على المصدر: تعريف واحد للجدول.

### UJ-PLAN-12
- التيست: `test/uj-plan-12.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-12: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36SAGAX5","error_en":"Internal error. Reference: E36SAGAX5","ref":"E36SAGAX5"}`
- الإصلاح `963a7a8f` ← نجح: 4 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: أول كوميت للخطط `7f19efee` كان بيرجع ٥٠٠ على قاعدة التطبيق (عمود `locked` ناقص)، واتصلّح في `963a7a8f`.

### UJ-PLAN-14
- التيست: `test/uj-plan-14.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-14: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36O15CJ4","error_en":"Internal error. Reference: E36O15CJ4","ref":"E36O15CJ4"}`
- الإصلاح `963a7a8f` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-15
- التيست: `test/uj-plan-15.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-15: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36O2YMZK","error_en":"Internal error. Reference: E36O2YMZK","ref":"E36O2YMZK"}`
- الإصلاح `963a7a8f` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-16
- التيست: `test/uj-plan-16.named.test.cjs`
- الأب `dcd768da` ← فشل: `✗ x UJ-PLAN-16: سطر «سعر تقديري من خطة النقل» على العقد — {"id":1,"party_code":"CD-P1","kind":"fixed","trucks_count":1,"truck_type":"تريلا ستارة","duration":"٣ شهور","from_place":"العاشر من رمضان","to`
- الإصلاح `03b17992` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-PLAN-18.1.1
- التيست: `test/uj-plan-18-1-1.named.test.cjs`
- الأب `e5f146b9` ← فشل: `✗ x UJ-PLAN-18.1.1: تنبيه تصريح بيسمّي العربية TR-N1 — مفيش تنبيهات`
- الإصلاح `dbb96df2` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-PRICE-10
- التيست: `test/uj-price-10.named.test.cjs` (غلاف على `test/uj-price-09-10-12-quotes-roles.test.js`)
- الأب `a986c37b` ← فشل: `✗ x UJ-PRICE-10: ٣-ب) المبيعات مابيسجّلوش رد مورد (قرار محمد)`
- الإصلاح `d3ba20b9` ← نجح: 33 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-ROLES-ALLOWS ⚠️
- التيست: `test/uj-roles-allows.named.test.cjs`
- الأب `b0d9f899` ← فشل: `✗ x UJ-ROLES-ALLOWS: المدير مسموح له — رمت: R.allows is not a function`
- الإصلاح `65c87cab` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### WB-03-06-TEL-LINKS-EXIST
- التيست: `test/wb-03-06-tel-links-exist.named.test.cjs`
- الأب `fabe3f33` ← فشل: `✗ x WB-03-06-TEL-LINKS-EXIST: public/app.js مافيهوش بناء/استخدام روابط tel: — سطور=4309,14865`
- الإصلاح `c8ed6450` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: فحص على مصدر `public/app.js` (مفيش متصفح). تعريف `telHref` لسه موجود على HEAD بس محدش بيستخدمه.

### uj-silent-catch-money
- التيست: `test/uj-silent-catch-money.named.test.cjs` (غلاف على `test/uj-silent-catch-money.test.js`)
- الأب `5dd344f1` ← فشل: `✗ x uj-silent-catch-money: invoices.js — مفيش catch فاضي على D.bump بعد حفظ الدفعة`
- الإصلاح `88af1669` ← نجح: 17 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### BACKUP-NOT-OFF-SERVER ⚠️
- التيست: `test/backup-not-off-server.named.test.cjs` (غلاف على `test/backup-not-off-server.test.js`)
- الأب `4313a059` ← فشل: `✗ x BACKUP-NOT-OFF-SERVER: استثناء: TypeError: offsite.upload is not a function`
- الإصلاح `456dae1b` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### CLIENT-DOCS-GATE-PARTIAL
- التيست: `test/client-docs-gate-partial.named.test.cjs` (غلاف على `test/client-docs-267.test.js`)
- الأب `67d6c50e` ← فشل: `✗ x CLIENT-DOCS-GATE-PARTIAL: ١) نوع الحساب مش مسجّل ⇒ رفض — قبل أي طلب نقل لازم تكون أوراقك مرفوعة على حسابك: بطاقة الرقم القومي للأفراد أو السجل التجاري للشركا`
- الإصلاح `4e1335a6` ← نجح: 0 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### CUSTODY-NO-CAP
- التيست: `test/custody-no-cap.named.test.cjs`
- الأب `e8d373eb` ← فشل: `✗ x CUSTODY-NO-CAP: عهدة ٥٠٠٠ على نقلة متحصّلها صفر بتترفض برسالة السقف — 200 {"code":"CU-001"}`
- الإصلاح `b07fe179` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: التيست على الإنشاء. شطر التعديل (`fcf278e0`) مالوش فرق سلوكي: المبلغ والجهة والنقلة مقفولين أصلًا بعد الإنشاء.

### DOCMARK-WATERMARK-BROKEN-PROD
- التيست: `test/docmark-watermark-broken-prod.named.test.cjs`
- الأب `a1db1696` ← فشل: `✗ x DOCMARK-WATERMARK-BROKEN-PROD: الخط المختار هو NotoNaskhArabic اللي في الشجرة — FONT=None`
- الإصلاح `9e7f809b` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: الفحص التاني (مفيش `load_default`) فحص على المصدر.

### DWELL-FEE-NOT-INVOICED
- التيست: `test/dwell-fee-not-invoiced.named.test.cjs`
- الأب `6a34595f` ← فشل: `✗ x DWELL-FEE-NOT-INVOICED: المفتاح مقفول (الافتراضي): صفر سطور عطلة — سطور=1`
- الإصلاح `88bc9a30` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### FEATURES-NOT-MOUNTED-ON-PROD
- التيست: `test/features-not-mounted-on-prod.named.test.cjs`
- الأب `68f4b261` ← فشل: `✗ x FEATURES-NOT-MOUNTED-ON-PROD: GET /api/credit-notes مش ٤٠٤ — 404 {"error":"مسار غير موجود","error_en":"Route not found"}`
- الإصلاح `a3fff951` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### FX-CENTER-VIEWS-MISSING
- التيست: `test/fx-center-views-missing.named.test.cjs`
- الأب `4edb4502` ← فشل: `✗ x FX-CENTER-VIEWS-MISSING: العرض v_ledger_unified اتعمل عند الإقلاع — no such table: v_ledger_unified`
- الإصلاح `d476191e` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### GATE-PASSED-ENV-OPENS-DEPLOY
- التيست: `test/gate-passed-env-opens-deploy.named.test.cjs` (غلاف على `test/deploy-gate-env-bypass.test.js`)
- الأب `fbf9a3dd` ← فشل: `✗ x GATE-PASSED-ENV-OPENS-DEPLOY: النمط القديم (GATE_PASSED:-0) اتشال من deploy-guarded.sh`
- الإصلاح `995e2354` ← نجح: 13 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### GATES-KEYED-ON-FREE-TEXT
- التيست: `test/gates-keyed-on-free-text.named.test.cjs`
- الأب `3c863b68` ← فشل: `✗ x GATES-KEYED-ON-FREE-TEXT: نقلة حالتها «ملغي» بترفضها بوابة التسليم كملغاة — {"ok":false,"why":"BALANCE_OPEN","due":100,"collected":0,"missing":100,"cur":"جنيه","terms":null,"message":"البضاعة ماتت`
- الإصلاح `73bf51e0` ← نجح: 3 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### HARNESS-ENGLISH-OK-MARKERS
- التيست: `test/harness-english-ok-markers.named.test.cjs` (غلاف على `test/harness-english-ok-markers.test.cjs`)
- الأب `fabe3f33` ← فشل: `✗ x HARNESS-ENGLISH-OK-MARKERS: run-all بيستخدم العدّاد المشترك — null`
- الإصلاح `c95748d9` ← نجح: 6 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### INFRA-ENFORCE-CONFLICT
- التيست: `test/infra-enforce-conflict.named.test.cjs`
- الأب `963a7a8f` ← فشل: `✗ x INFRA-ENFORCE-CONFLICT: الاعتماد بيعدّي والرخصة مرفوعة — 400 {"error":"ارفع مستندات الشاحنة المطلوبة قبل الاعتماد: ترخيص (نوع المركبة: تريلا)","error_en":"Something w`
- الإصلاح `36902699` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### INTEG-HEAD-MOVES-DIRECT
- التيست: `test/integ-head-moves-direct.named.test.cjs` (غلاف على `test/prod-branch-guards.test.js`)
- الأب `a75357dc` ← فشل: `✗ x INTEG-HEAD-MOVES-DIRECT: PROD-BRANCH-UNDOCUMENTED: السكربتين والتوثيق موجودين`
- الإصلاح `f8a96fbd` ← نجح: 11 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### ISTEST-FLAG-UNRELIABLE
- التيست: `test/istest-flag-unreliable.named.test.cjs`
- الأب `ca8337c7` ← فشل: `✗ x ISTEST-FLAG-UNRELIABLE: حساب حقيقي (is_test=0) دخل قبل كده مايتقفلش باسمه — 401 {"error":"اسم المستخدم أو كلمة المرور غير صحيحة","error_en":"Wrong username or password"}`
- الإصلاح `d57bfc00` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT
- التيست: `test/journal-invoice-vat-double-deduct.named.test.cjs`
- الأب `2d54b391` ← فشل: `✗ x JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT: القيد متوازن على ١١٤٠ (١٠٠٠ صافي + ١٤٠ ضريبة) — 1140 مقابل 1000`
- الإصلاح `1cf342fe` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: العيب دخل في `4bc2a02e` واتصلّح في `1cf342fe`.

### MERGE-DROPPED-CODE
- التيست: `test/merge-dropped-code.named.test.cjs`
- الأب `fd8acd8a` ← فشل: `✗ x MERGE-DROPPED-CODE: kaVolumeTiers متصدّرة من pricing — undefined`
- الإصلاح `f9d08c0a` ← نجح: 3 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### MISSING-TABLES-SWALLOW-WRITES
- التيست: `test/missing-tables-swallow-writes.named.test.cjs`
- الأب `4ee06617` ← فشل: `✗ x MISSING-TABLES-SWALLOW-WRITES: بعد الإقلاع جدول content_items موجود — no such table: content_items`
- الإصلاح `9f6ca563` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### OWNER-LINK-GOES-TO-DOWNLOAD
- التيست: `test/owner-link-goes-to-download.named.test.cjs`
- الأب `421794f7` ← فشل: `✗ x OWNER-LINK-GOES-TO-DOWNLOAD: /supplier/ بيحوّل على الويب الشغال «/» — 301 → /download`
- الإصلاح `cd7c3f18` ← نجح: 3 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### PAYGATE-GUARD-FAILS-OPEN
- التيست: `test/paygate-guard-fails-open.named.test.cjs` (غلاف على `test/paygate-guard-fails-open.test.cjs`)
- الأب `e39a42eb` ← فشل: `✗ x PAYGATE-GUARD-FAILS-OPEN: الحساب وقع ⇒ بوابة التحميل مش بترجع ok:true — {"ok":true,"why":"COMPUTE_FAILED","mode":"block","error":"compute exploded"}`
- الإصلاح `e680e9b2` ← نجح: 9 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### PAYOUTGATE-OPENS-ON-FAILURE
- التيست: `test/payoutgate-opens-on-failure.named.test.cjs` (غلاف على `test/payoutgate-opens-on-failure.test.cjs`)
- الأب `e8d373eb` ← فشل: `✗ x PAYOUTGATE-OPENS-ON-FAILURE: نقلة مش مقروءة ⇒ البوابة مقفولة (مش مفتوحة) — {"ok":true,"why":"NO_OP","mode":"block"}`
- الإصلاح `b07fe179` ← نجح: 9 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### PROD-BRANCH-UNDOCUMENTED
- التيست: `test/prod-branch-undocumented.named.test.cjs` (غلاف على `test/prod-branch-guards.test.js`)
- الأب `a75357dc` ← فشل: `✗ x PROD-BRANCH-UNDOCUMENTED: السكربتين والتوثيق موجودين`
- الإصلاح `f8a96fbd` ← نجح: 11 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### PROD-NOT-DEPLOYED-FROM-RELEASE
- التيست: `test/prod-not-deployed-from-release.named.test.cjs` (غلاف على `test/prod-branch-guards.test.js`)
- الأب `a75357dc` ← فشل: `✗ x PROD-NOT-DEPLOYED-FROM-RELEASE: PROD-BRANCH-UNDOCUMENTED: السكربتين والتوثيق موجودين`
- الإصلاح `f8a96fbd` ← نجح: 11 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED
- التيست: `test/retention-audit-legal-not-implemented.named.test.cjs`
- الأب `bd461d5e` ← فشل: `✗ x RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: صف تدقيق عمره ١٣ شهر محسوب مستحق — audit_due=undefined`
- الإصلاح `45f6b8d4` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### SCHEMA-MISSING-COLUMNS-29
- التيست: `test/schema-missing-columns-29.named.test.cjs`
- الأب `cfb48d8c` ← فشل: `✗ x SCHEMA-MISSING-COLUMNS-29: الخمس جداول موجودة — ناقص=debt_plans,debt_installments,debt_invoices,deposit_receipts,client_truck_asks`
- الإصلاح `766718e5` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### SETTLE-GATE-POD-AND-OWNERLOCK
- التيست: `test/settle-gate-pod-and-ownerlock.named.test.cjs`
- الأب `f94e13bc` ← فشل: `✗ x SETTLE-GATE-POD-AND-OWNERLOCK: من غير POD = 400 — 200 {"ok":true,"status":"مقفولة بموافقة العميل","settle_client_ok":"موافق","settle_client_at":"2026-12-25T17:04:37.0`
- الإصلاح `7786ea01` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### SIGNUP-CREATES-NO-PARTY
- التيست: `test/signup-creates-no-party.named.test.cjs`
- الأب `80346058` ← فشل: `✗ x SIGNUP-CREATES-NO-PARTY: المستخدم الجديد مربوط بطرف (users.party) — {"party":null}`
- الإصلاح `16db6511` ← نجح: 3 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### SILENT-CATCH-MASKS-SCHEMA
- التيست: `test/silent-catch-masks-schema.named.test.cjs`
- الأب `0256eb8c` ← فشل: `✗ x SILENT-CATCH-MASKS-SCHEMA: الجداول موجودة بعد الإقلاع — ناقص=agent_targets,agent_referrals,contract_archive,owner_refresh,trip_calls`
- الإصلاح `b2b03707` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### STAFF-DASHBOARD-LINK-TO-DOWNLOAD
- التيست: `test/staff-dashboard-link-to-download.named.test.cjs`
- الأب `16db6511` ← فشل: `✗ x STAFF-DASHBOARD-LINK-TO-DOWNLOAD: /staff/ بيحوّل على /app/staff/ — 200 → `
- الإصلاح `da19b914` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### SUPPLIER-PREPOD-FAILOPEN
- التيست: `test/supplier-prepod-failopen.named.test.cjs`
- الأب `2ae75465` ← فشل: `✗ x SUPPLIER-PREPOD-FAILOPEN: الفحص الواقع = الصرف موقوف برسالة واضحة — 400 {"error":"السداد هيعدّي مستحق المورد على النقلة OP-2026-001: المستحق 80، المسدد قبل الدفعة 0، الدفعة 100. راجع المبلغ مع الم`
- الإصلاح `a2d59eb9` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### SUPPLIER-QUOTE-UNUSED ⚠️
- التيست: `test/supplier-quote-unused.named.test.cjs` (غلاف على `test/supplier-quote-unused.test.cjs`)
- الأب `50c0e77f` ← فشل: `✗ x SUPPLIER-QUOTE-UNUSED: supplier-quote-unused.test.cjs وقع (1) — TypeError: Q.applyReply is not a function`
- الإصلاح `9a88ac4a` ← نجح: 9 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### TAX-BY-PARTY-REVERTED
- التيست: `test/tax-by-party-reverted.named.test.cjs`
- الأب `ce9b47c1` ← فشل: `✗ x TAX-BY-PARTY-REVERTED: المحاسب بيقرا تقرير الضريبة لكل عميل — 404 {"error":"مسار غير موجود","error_en":"Route not found"}`
- الإصلاح `82ca32f0` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-AUTH-05
- التيست: `test/uj-auth-05.named.test.cjs`
- الأب `5cb92cf4` ← فشل: `✗ x UJ-AUTH-05: غير المتحقق بيتوقف عند صرف مصروف (/api/expenses/EX-1/pay) — verifyGate رجّع null`
- الإصلاح `5a8c9245` ← نجح: 4 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-ERR-01
- التيست: `test/uj-err-01.named.test.cjs`
- الأب `1252c578` ← فشل: `✗ x UJ-ERR-01: POST /api/client-errors من حساب البوابة → ٢٠٠ — 403 {"error":"هذه الشاشة غير متاحة لنوع حسابك «بوابة». كلّم مسؤول الحساب لو محتاجها.","error_en":"This screen is not available for your a`
- الإصلاح `78fa07c6` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-MAINT-01
- التيست: `test/uj-maint-01.named.test.cjs`
- الأب `449376c9` ← فشل: `✗ x UJ-MAINT-01: GET /api/truck-maint = 200 — 500 {"error":"خطأ داخلي. المرجع: E38K77NWD","error_en":"Internal error. Reference: E38K77NWD","ref":"E38K77NWD"}`
- الإصلاح `07b10146` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-PLAN-10
- التيست: `test/uj-plan-10.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-10: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36NXJ4V6","error_en":"Internal error. Reference: E36NXJ4V6","ref":"E36NXJ4V6"}`
- الإصلاح `963a7a8f` ← نجح: 3 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-11
- التيست: `test/uj-plan-11.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-11: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36NZBBJA","error_en":"Internal error. Reference: E36NZBBJA","ref":"E36NZBBJA"}`
- الإصلاح `963a7a8f` ← نجح: 3 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-13
- التيست: `test/uj-plan-13.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-13: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36SCBHO9","error_en":"Internal error. Reference: E36SCBHO9","ref":"E36SCBHO9"}`
- الإصلاح `963a7a8f` ← نجح: 4 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-17
- التيست: `test/uj-plan-17.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-17: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36O4R30M","error_en":"Internal error. Reference: E36O4R30M","ref":"E36O4R30M"}`
- الإصلاح `963a7a8f` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-18
- التيست: `test/uj-plan-18.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-18: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36O6JZZ5","error_en":"Internal error. Reference: E36O6JZZ5","ref":"E36O6JZZ5"}`
- الإصلاح `963a7a8f` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-18.1
- التيست: `test/uj-plan-18-1.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-18.1: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36O8BB8R","error_en":"Internal error. Reference: E36O8BB8R","ref":"E36O8BB8R"}`
- الإصلاح `963a7a8f` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-18.2
- التيست: `test/uj-plan-18-2.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-18.2: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36OA1RYK","error_en":"Internal error. Reference: E36OA1RYK","ref":"E36OA1RYK"}`
- الإصلاح `963a7a8f` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-18.3
- التيست: `test/uj-plan-18-3.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-18.3: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36OBRJE3","error_en":"Internal error. Reference: E36OBRJE3","ref":"E36OBRJE3"}`
- الإصلاح `963a7a8f` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-8
- التيست: `test/uj-plan-8.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-8: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36NOI15C","error_en":"Internal error. Reference: E36NOI15C","ref":"E36NOI15C"}`
- الإصلاح `963a7a8f` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PLAN-9
- التيست: `test/uj-plan-9.named.test.cjs`
- الأب `885671a9` ← فشل: `✗ x UJ-PLAN-9: إنشاء خطة نقل من البوابة — 500 {"error":"خطأ داخلي. المرجع: E36NVGGKL","error_en":"Internal error. Reference: E36NVGGKL","ref":"E36NVGGKL"}`
- الإصلاح `963a7a8f` ← نجح: 3 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: زي ملاحظة UJ-PLAN-12: قبل `7f19efee` الراوت ٤٠٤، ومن `7f19efee` لحد `963a7a8f` الإنشاء ٥٠٠.

### UJ-PRICE-12
- التيست: `test/uj-price-12.named.test.cjs`
- الأب `380b1ef3` ← فشل: `✗ x UJ-PRICE-12: طلب السعر بقى بند متابعة — 200 {"rows":[],"statuses":["مفتوح","مستني رد","متعطل","مقفول"],"parties":[],"today":"2026-12-25","can":{"create":true,"update":true}}`
- الإصلاح `9de4664e` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-RF-3
- التيست: `test/uj-rf-3.named.test.cjs` (غلاف على `test/referral-rf.test.cjs`)
- الأب `7f59b722` ← فشل: `✗ x UJ-RF-3: قيمة القيد = قيمة المكافأة`
- الإصلاح `671490c5` ← نجح: 35 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-SC-02
- التيست: `test/uj-sc-02.named.test.cjs`
- الأب `cad7fe35` ← فشل: `✗ x UJ-SC-02: العميل بيضيف موظف — 403 {"error":"هذه الشاشة غير متاحة لنوع حسابك «بوابة». كلّم مسؤول الحساب لو محتاجها.","error_en":"This screen is not available for your account type (Portal). Ask y`
- الإصلاح `ab38b6f5` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### UJ-VR-02
- التيست: `test/uj-vr-02.named.test.cjs`
- الأب `96861571` ← فشل: `✗ x UJ-VR-02: الكود الجديد صلاحيته ٣٠ يوم — days=null`
- الإصلاح `cad7fe35` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### WB-02
- التيست: `test/wb-02.named.test.cjs`
- الأب `2f5d14d1` ← فشل: `✗ x WB-02: مفيش رابط tel: في الصفحة العامة — href="tel:+201099999999"`
- الإصلاح `2b443656` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: الإصلاح `2b443656`، مش `d5ab7573` (لوحده بيسيب رابط `tel:` في صفحات SEO).

### uj-ct07
- التيست: `test/uj-ct07.named.test.cjs`
- الأب `518ad58a` ← فشل: `✗ x uj-ct07: كل إدخال فيه kind — test/uj-ct03-contract-sign.test.js`
- الإصلاح `ccfa09c5` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: العيب كان في فيكستشر تيستات (من غير `kind`)، فالفحص على نص كل `INSERT`.

### CANCELLED-TRIP-NOT-FILTERED
- التيست: `test/cancelled-trip-not-filtered.named.test.cjs` (غلاف على `test/cancelled-trip-not-filtered.test.js`)
- الأب `0a2f1296` ← فشل: `✗ x CANCELLED-TRIP-NOT-FILTERED: ٢) شرط SQL جاهز للاستخدام — COALESCE(o.status,'') <> 'ملغاة'`
- الإصلاح `b0b15645` ← نجح: 13 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### COLLECT-GUARD-FAIL-CLOSED
- التيست: `test/collect-guard-fail-closed.named.test.cjs`
- الأب `ec73e103` ← فشل: `✗ x COLLECT-GUARD-FAIL-CLOSED: البوابة مابترميش خطأ خام لما القراءة تفشل — التحقق من مديونية العميل مش شغال دلوقتي — كلّم المسؤول المالي.`
- الإصلاح `0a2f1296` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: سلوكي في وضع المنع. التيست القديم `collect-guard-fail-closed.test.cjs` اتحدّث على قرار `6c932899` (فشل القراءة يقفل حتى في وضع التحذير).

### CUSTODYFLOW-STRING-FALSE
- التيست: `test/custodyflow-string-false.named.test.cjs` (غلاف على `test/custodyflow-string-false.test.js`)
- الأب `d9a478e3` ← فشل: `✗ x CUSTODYFLOW-STRING-FALSE: ١) has_custody='1' بيعني عهدة (مش false) :: {"ok":true,"required":false,"conditions":[],"blocked":[],"code":"no_custody"}`
- الإصلاح `f75a64df` ← نجح: 6 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### DEAD-EXPORT-OFFER-ALERT
- التيست: `test/dead-export-offer-alert.named.test.cjs`
- الأب `4a2d6d0f` ← فشل: `✗ x DEAD-EXPORT-OFFER-ALERT: إنشاء الطلب نادى تنبيه غرفة التحكم (notifyNewOffer) — نداءات=0`
- الإصلاح `0b06b5e5` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: التيست سلوكي: طلب من `POST /api/offers` لازم ينادي التنبيه (النداء دلوقتي من `db.insert`). التيست القديم `dead-export-offer-alert.test.cjs` اتحدّث لنفس السلوك.

### DOCSCORE-APPROVE-SILENT-200
- التيست: `test/docscore-approve-silent-200.named.test.cjs` (غلاف على `test/docscore-approve-id.test.js`)
- الأب `41eb2dc4` ← فشل: `✗ x DOCSCORE-APPROVE-SILENT-200: من غير attachment_id → ٤٠٠ :: status 200 {"ok":true,"entity":"trucks","code":"TRK-AP","kind":"توكيل","attachment_id":null,"state":"معتمد"`
- الإصلاح `4dfbdc47` ← نجح: 6 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### DOCSCORE-REQUIRES-UNUPLOADABLE-KINDS
- التيست: `test/docscore-requires-unuploadable-kinds.named.test.cjs` (غلاف على `test/docscore-requires-unuploadable-kinds.test.js`)
- الأب `62d9d43a` ← فشل: `✗ x DOCSCORE-REQUIRES-UNUPLOADABLE-KINDS: ١) «فيش جنائي» = صحيفة الحالة الجنائية`
- الإصلاح `e57ebbfd` ← نجح: 9 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### DOCSCORE-SWEEP-NEVER-CALLED
- التيست: `test/docscore-sweep-never-called.named.test.cjs` (غلاف على `test/docscore-sweep-never-called.test.js`)
- الأب `10684c2c` ← فشل: `✗ x DOCSCORE-SWEEP-NEVER-CALLED: ١) server.js بينادي docscore.sweep() :: مفيش نداء`
- الإصلاح `b35f0910` ← نجح: 5 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### DOCSGATE-CATCH-OPENS-GATE
- التيست: `test/docsgate-catch-opens-gate.named.test.cjs` (غلاف على `test/docsgate-catch-opens-gate.test.js`)
- الأب `eb2993ff` ← فشل: `✗ x DOCSGATE-CATCH-OPENS-GATE: ١) فيه بوابة صارمة (docscore.gateStrict)`
- الإصلاح `62d9d43a` ← نجح: 10 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### DRIVER-STAGE-EVENTS-SILENT-CATCH
- التيست: `test/driver-stage-events-silent-catch.named.test.cjs` (غلاف على `test/driver-stage-events-silent-catch.test.js`)
- الأب `2d421ff4` ← فشل: `✗ x DRIVER-STAGE-EVENTS-SILENT-CATCH: ١) فيه معالج للأخطاء (markStageAutoError)`
- الإصلاح `4e35c10f` ← نجح: 7 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT
- التيست: `test/empty-client-class-skips-deposit.named.test.cjs`
- الأب `e39a42eb` ← فشل: `✗ x EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: فئة فاضية = البوابة مقفولة (بيدفع عربون) — {"ok":true,"why":"CLIENT_EXEMPT","mode":"warn","client_class":null}`
- الإصلاح `e680e9b2` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### FACE-REF-DEAD-READERS
- التيست: `test/face-ref-dead-readers.named.test.cjs` (غلاف على `test/face-ref-dead-readers.test.cjs`)
- الأب `84f2212a` ← فشل: `✗ x FACE-REF-DEAD-READERS: (١) assigngate.faceCheck: مرجع ميت = مش معتمدة`
- الإصلاح `16adcc10` ← نجح: 12 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### FACE-REF-NOT-LINKED
- التيست: `test/face-ref-not-linked.named.test.cjs` (غلاف على `test/face-ref-not-linked.test.cjs`)
- الأب `600eb8b3` ← فشل: `✗ x FACE-REF-NOT-LINKED: (١) مرجع لمستند غير موجود = البوابة ترفض (face في الناقص)`
- الإصلاح `84f2212a` ← نجح: 5 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### LOAD-PAY-GATE-DEFAULTS-WARN
- التيست: `test/load-pay-gate-defaults-warn.named.test.cjs`
- الأب `36534f79` ← فشل: `✗ x LOAD-PAY-GATE-DEFAULTS-WARN: وضع بوابة التحميل الافتراضي block — warn`
- الإصلاح `cfde48ea` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS
- التيست: `test/logout-hash-only-keeps-old-sessions.named.test.cjs` (غلاف على `test/logout-hash-only-keeps-old-sessions.test.js`)
- الأب `ca45502d` ← فشل: `✗ x LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS: ٤) الخروج نفسه ما زوّدش أي إلغاء على توكنات التحديث :: قبل: 1 · بعد الخروج: 2`
- الإصلاح `10115673` ← نجح: 12 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### PAY-METHOD-UNVALIDATED ⚠️
- التيست: `test/pay-method-unvalidated.named.test.cjs` (غلاف على `test/uj-pay-method.test.js`)
- الأب `bcce363d` ← فشل: `✗ x PAY-METHOD-UNVALIDATED: موديول paymethod موجود`
- الإصلاح `8d31c892` ← نجح: 17 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### PENDING-ACCOUNT-HANG
- التيست: `test/pending-account-hang.named.test.cjs`
- الأب `c2a1ebef` ← فشل: `✗ x PENDING-ACCOUNT-HANG: 403 برسالة «بانتظار المراجعة» — 200 {"ok":true,"refresh_token":"055f3461128906a174bf1fc2dc2fe635d1179062a9d138b381eadb2cf95cf40d4559313640d990d9`
- الإصلاح `634f288c` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### PREDEPLOY-GATE-BLIND-EN
- التيست: `test/predeploy-gate-blind-en.named.test.cjs` (غلاف على `test/predeploy-gate-marks.test.js`)
- الأب `ed1d8420` ← فشل: `✗ x PREDEPLOY-GATE-BLIND-EN: علامات نجاح بس + rc=0 يعنى PASS`
- الإصلاح `b05c3fe6` ← نجح: 5 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### RADAR-EMPTY-PING-ON-DEVICE ⚠️
- التيست: `test/radar-empty-ping-on-device.named.test.cjs` (غلاف على `test/11b-def-radar-01.test.js`)
- الأب `fa77a77b` ← فشل: `✗ x RADAR-EMPTY-PING-ON-DEVICE: دالة radarFresh موجودة`
- الإصلاح `75d579ee` ← نجح: 10 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### SCHEMA-COLS-TRUTH-TEST-BROKEN
- التيست: `test/schema-cols-truth-test-broken.named.test.cjs`
- الأب `3665496d` ← فشل: `✗ x SCHEMA-COLS-TRUTH-TEST-BROKEN: test/schema-cols-truth.test.js بيعدّي — Error: no such table: load_posts | SQL: INSERT INTO load_posts(code,from_place,to_place,cargo,t`
- الإصلاح `1e9baeea` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### SEC-REVIEWER-GATE-BYPASS
- التيست: `test/sec-reviewer-gate-bypass.named.test.cjs`
- الأب `3a5c884c` ← فشل: `✗ x SEC-REVIEWER-GATE-BYPASS: reviewer بيترفض ٤٠٣ على POST /api/links — 400 {"error":"مسار غير معروف.","error_en":"Unknown route."}`
- الإصلاح `79f47535` ← نجح: 6 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: **أمني:** بيفشل على `1f53202d`: دور المراجع بيوصل لمسارات كتابة هناك.

### UJ-ORDER-19
- التيست: `test/uj-order-19.named.test.cjs` (غلاف على `test/uj-order-19-form-harness.test.js`)
- الأب `5fbdee90` ← فشل: `✗ x UJ-ORDER-19: ١) سطر الرسم مابقاش يستخدم panes[step-1]`
- الإصلاح `2d421ff4` ← نجح: 10 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: التيست الموجود بيفحص رسم خطوات فورم الطلب، ومطابقته لاسم البند «المراجعة والإرسال» ضعيفة.

### UJ-PRICE-09
- التيست: `test/uj-price-09.named.test.cjs` (غلاف على `test/uj-price-09-candidates-truck-type.test.js`)
- الأب `91e142be` ← فشل: `✗ x UJ-PRICE-09: طلب «تريلا» بيلاقي «تريلا ستارة» و«تريلا قلاب» (مطابقة متسامحة) — 0`
- الإصلاح `fcc7e56a` ← نجح: 10 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### WB-01
- التيست: `test/wb-01.named.test.cjs` (غلاف على `test/uj-notif-sos.test.js`)
- الأب `478443a8` ← فشل: `✗ x WB-01: الاستغاثة أولويتها مستعجل دايمًا — {"priority":"normal","key":"other","via":"default"}`
- الإصلاح `d3400646` ← نجح: 6 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### WB-03
- التيست: `test/wb-03.named.test.cjs` (غلاف على `test/wb-03-no-contact-numbers.test.js`)
- الأب `22db20ae` ← فشل: `✗ x WB-03: مفيش أرقام موبايل مكشوفة في 54 صفحة عامة — quote.html → 201000000000, 1000192313`
- الإصلاح `742423a4` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: الزوج على أرقام التواصل في الصفحات العامة (`22db20ae` ← `742423a4`).

### WITHDRAW-NOT-MARKED-NOTIFIED ⚠️
- التيست: `test/withdraw-not-marked-notified.named.test.cjs` (غلاف على `test/uj-quote-withdraw-notify.test.js`)
- الأب `19e454a2` ← فشل: `✗ x WITHDRAW-NOT-MARKED-NOTIFIED: (أ) السحب نجح — Q.withdraw is not a function`
- الإصلاح `7108e6a7` ← نجح: 8 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### UJ-ACC-08
- التيست: `test/uj-acc-08.named.test.cjs`
- الأب `c2050f23` ← فشل: `✗ x UJ-ACC-08: operations بيترفض 403 «القفل المالي للحسابات أو الإدارة فقط» — 400 {"error":"النقلة OP-2026-001 بعد تاريخ 2026-12-10: لا قفل مالي بدون إثبات تسليم (صورة، أو توقيع العميل، أو كود ٤ أرقام`
- الإصلاح `4982e9ca` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: بند مطلوب بالاسم (مش من صفوف «آه»).

### UJ-MT-02
- التيست: `test/uj-mt-02.named.test.cjs`
- الأب `43ce263e` ← فشل: `✗ x UJ-MT-02: كشف العربية بيعرض مصروف الصيانة ١٢٠٠ في شهره — 200 {"code":"TR-001","head_plate":"MT-2","trailer":null,"trailer_plate":"","type":"تريلا","empty_kg":null,"gross_kg":null,"body_type":null,`
- الإصلاح `b0e36178` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح
- ملاحظة: بند مطلوب بالاسم. الفرع المرجعي `e39aa8ed` مش موجود (`instinct/proof-19-1225` راسه `d96e489f` وفيه التيست القديم بس). كوميت الإصلاح لقيته بالبحث في الكود: `b0e36178` (WP-13) هو اللي ضاف كشف مصاريف العربية. التيست القديم بيعدّي على أبو `d443d695` لأن `b0e36178` قبله. جزء حساب المالك (`caracct`) موجود من أول snapshot (`827cb7fc`).

## محتاج بناء أو قرار

### DRILL-TEMPLATE-CACHE-MAKES-RUNS-NON-REPRODUCIBLE
- التيست: `test/drill-template-cache-makes-runs-non-reproducible.named.test.cjs` — **بيفشل على HEAD**
- الإصلاح `cda2ba29` (أبوه يفشل وهو يعدّي)، بس **اتكسر بعد كده**: `ops/schema-template.js` بيعدّ تعليق في `schema.sql` (سطر ٤٨٦١، دخل مع `2ae75465`) على إنه جدول اسمه `IF`، فبيخرج بكود ٣ (`TPL_NAMES=599 TPL_TABLES=598`) و`ops/test-gate.sh` هيرفض أي ران.

### DWELL-ACK-CLOSED-BY-CODE-COMMENT
- التيست: `test/dwell-ack-closed-by-code-comment.named.test.cjs` — **بيفشل على HEAD**
- `POST dwell-ack` لسه بيرجع 410. فيه إصلاح **مش مدموج**: `9f7d70fe` على `instinct/reopen-dwell-ack-1225` (أبوه `8bd20d06` يفشل وهو يعدّي). الشيت بيقول محتاج قرار محمد.

### TRACK-CLIENT-HIDDEN-FIELDS
- التيست: `test/track-client-hidden-fields.named.test.cjs` — **بيفشل على HEAD**
- `/api/portal/home` بيرجّع تليفون السواق للعميل بعد بدء الرحلة، حتى من غير صلاحيات مكتوبة. ده مقصود في الكود (`UJ-CLIENT-10`) بس عكس نص البند، فمحتاج قرار. السعر والتأمين مش ظاهرين، ورد الطلب والرادار نضاف.

### DOC-TEMPLATE-ENGINE
- **محتاج بناء**: مفيش `doc_templates` في الكود ولا على فروع instinct.

### I18N-VISIBLE-STRINGS-4065
- **محتاج بناء**: الشيت بيقول ٤٠٦٥ نص، وتنفيذه آخر بند بأمر محمد.

### APP-CARGO-VALUE-FIELD
- **محتاج بناء** على السيرفر (`cargo_value` في `meta.js` من غير `reqNew`)، وتغيير التطبيق نفسه مش في الريبو. الشيت كاتب «مش عيب — السلوك موجود أصلًا» عن التطبيق.

## تيست بيعدّي على HEAD من غير أب يفشل

### EMPTY-INVOICE-NO-LEDGER
- التيست: `test/empty-invoice-no-ledger.named.test.cjs`
- الشيت: «مبني قبل التاريخ». أبو `1ac37152` بيعدّي.

### SHIPMENT-ORDER-500
- التيست: `test/shipment-order-500.named.test.cjs`
- اتجرّب على `6c932899^` و`8ddfea9e` و`04928967` و`1f53202d`: مفيش كوميت منهم بيرجّع ٥٠٠. التيست بيفحص رفض العميل المتأخر (400) ووقوع قراءة الفواتير (4xx).

### TRACK-CLIENT-LIVE-MAP
- التيست: `test/track-client-live-map.named.test.cjs`
- السيرفر بيرجّع الموقع ووقته و`eta_min` في `/api/portal/order/:code` بس (مش في `/api/portal/home`). `eta_min` موجود من أول snapshot (`f18b6d55`) وأبوه مايقومش. **شاشة تطبيق العميل مش في الريبو فماتفحصتش**.

## من غير تيست لأسباب تانية

### REAL-FLEET-CANNOT-PASS-DOC-GATE
- مش عيب كود: قرار محمد إن الحد يفضل ٧٠/٦٠، والشغل تجميع ورق.

### UJ-DB-TRIG-01
- العيب على قاعدة برود القديمة (الشيت: «بره الكود»). فحص «كل triggers الحذف بتترجم» عدّى على كل الأنواع في التاريخ، فمسحته.

### BOL-ISSUE-PRINT-GATE-400
- البند مش محدد أنهي شرط في `PRINT_GATE` غلط (البوابة نفسها مقصودة، `bol.js:1278`). محتاج مثال لبوليصة المفروض تطلع.

