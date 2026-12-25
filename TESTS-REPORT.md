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
- الأب `22db20ae` ← فشل: `✗ x WB-03: مفيش أرقام موبايل مكشوفة في 54 صفحة عامة — quote.html → 201000192313, 1000192313`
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

<!-- PHASE2 -->
# المرحلة التانية — البنود العادية المبنية

القايمة من رسايل الكوميتات على `release-merge-1225` و`instinct/*` (أكواد ليها تغيير في كود المنتج، من غير موانع المرحلة الأولى). مستبعد منها بادئات وكيل التيستات التاني: EVT · EXP · FL · GV · I18N · OWNER-13 · PTN · RF · RT · SCORE · SEO · SLS · VENDOR.

الإثبات آلي: التيست اللي في الكوميت اتشغّل على الأب (خروج ١) وعلى الإصلاح وعلى HEAD (خروج ٠)، من غير شبكة. **ماراجعتش كل بند بالإيد** إن سطر الفشل بيخص البند نفسه.

## العدّاد

- أكواد في القايمة: **530**
- متحقق (أب يفشل ← إصلاح وHEAD يعدّوا): **339** (199 تيست اسمه بالبند أصلًا · 140 ملف `*.named.test.cjs` جديد)
  - منهم **77** ⚠️ فشل الأب «ملف أو دالة ناقصة» (دليل أضعف)، و**12** ⁑ التيست مشترك مع أكواد تانية في نفس الكوميت ومش ذاكر الكود.
- تيست بيفشل على HEAD (**محتاج مراجعة**، ممكن تيست قديم أو عيب): **63**
- ليه تيست بس مطلعش منه دليل: **79**
- مفيش تيست، محتاج يتكتب: **49**

## المتحقق

| البند | التيست | الأب | سطر الفشل | الإصلاح |
|---|---|---|---|---|
| ACCTDEL-ONE-COPY-PER-DAY | `acctdel-one-copy-per-day.named.test.cjs` | `b98391d2` | ✗ x ACCTDEL-ONE-COPY-PER-DAY: acctdel-daily-copy.test.cjs وقع (1) — throw new AssertionError(obj); | `31cb4bbb` |
| AGENT-COMM-SETTING | `agent-comm-setting.named.test.cjs` | `9de3c6ba` | ✗ x AGENT-COMM-SETTING: الافتراضي: عمولة الوكيل ٢٪ (نقلة فردية) :: 0.03 | `de7fe982` |
| AGENT-DRIVERS-500 | `agent-drivers-500.test.js` | `5a8c9245` | ✗ x AGENT-DRIVERS-500: GET agent/drivers بيرد 200 مش 500 :: 500 {"error":"خطأ داخلي. المرجع: E3AHA2FEV","error_en":"Internal error. Referenc | `74bfeea2` |
| API-NO-TIMEOUT | `api-no-timeout.named.test.cjs` | `74ceb19f` | ✗ x API-NO-TIMEOUT: مهلة افتراضية ١٥ ثانية | `b2a403ad` |
| APPJS-CACHE-RULE-MISS ⚠️ | `appjs-cache-rule-miss.named.test.cjs` | `74ceb19f` | ✗ x APPJS-CACHE-RULE-MISS: appjs-cache-versioned.test.js وقع (1) — Error: Cannot find module '../assetcache' | `8e8f7809` |
| ARCHIVE-ROWS | `archive-rows.named.test.cjs` | `65361795` | ✗ x ARCHIVE-ROWS: archivemeta بيصدّر countKeyTables | `dbd2516c` |
| ATTACH-KINDS | `attach-kinds.test.js` | `c2a1ebef` | ✗ x ATTACH-KINDS: رفع «إثبات ملكية» → ٢٠٠ :: status 400 {"error":"نوع المرفق غير معروف: «إثبات ملكية». اختار نوع من القايمة.","error_en":"Un | `41eb2dc4` |
| AUDIT-BACKLOG-1223 | `audit-backlog-1223.named.test.cjs` | `11b74998` | ✗ x AUDIT-BACKLOG-1223: ٨) fallbackCount بيرجّع عمر أقدم سطر :: age_h=undefined | `6136647e` |
| AUDIT-FALLBACK-1223 | `audit-fallback-1223.test.js` | `11b74998` | ✗ x AUDIT-FALLBACK-1223: ٨) fallbackCount بيرجّع عمر أقدم سطر :: age_h=undefined | `6136647e` |
| BACKUP-SILENT-SOURCE-SKIP | `backup-silent-source-skip.test.cjs` | `9022426c` | ✗ x BACKUP-SILENT-SOURCE-SKIP: بيان المصادر موجود (sourceManifest) ومصدَّر  undefined | `d5d32bd6` |
| CAPS-ROUTE-SPLIT | `caps-route-split.test.js` | `ef6d8119` | ✗ x CAPS-ROUTE-SPLIT: POST /api/caps بيروح لـcaps.js — رسالة الصلاحيات :: سقف المصروف يحدده صاحب الشاحنة وحده — وهذه الشاشة للمالك. | `283ed249` |
| CARGO-TYPES-ARABIC-ONLY | `cargo-types-arabic-only.named.test.cjs` | `a11f4f83` | ✗ x CARGO-TYPES-ARABIC-ONLY: cargo_types بقت بتتبعت من cargoListRows (فيها name_en) | `fa77a77b` |
| CLAIMSTORE-DUPLICATE-COLUMN-BOOT | `claimstore-duplicate-column-boot.test.js` | `5a0dcc3b` | ✗ x CLAIMSTORE-DUPLICATE-COLUMN-BOOT: ١) بوت على قاعدة جديدة ما بيسيبش duplicate column مبتلع :: [{"kind":"swallowed_write","msg":"duplicate | `597ebd4e` |
| CLEANUP-CSRF ⚠️ | `cleanup-csrf.test.js` | `7cc984a1` | ✗ x CLEANUP-CSRF: cleanup-csrf.test.js وقع (1) — Error: ENOENT: no such file or directory, open '/root/.p2wt/7cc984a1/ops/deadfiles.js' | `dfec1fbb` |
| CLIENT-15 | `client-15.named.test.cjs` | `34db4884` | ✗ x CLIENT-15: UJ-VENDOR-14 · بوابة المورد بتعرض التقييم والتجديدات | `9598fbcd` |
| CLIENT-TRUCK-TYPES-HIDE | `CLIENT-TRUCK-TYPES-HIDE.test.js` | `3ba685ec` | ✗ x CLIENT-TRUCK-TYPES-HIDE: const CLIENT_HIDDEN_TYPES موجود | `a25db690` |
| CLIENT-TRUCK-TYPES-SERVER-GUARD | `CLIENT-TRUCK-TYPES-SERVER-GUARD.test.js` | `bbdb7873` | ✗ x CLIENT-TRUCK-TYPES-SERVER-GUARD: clientTruckTypes() موجودة (تنقية المصدر) | `86daea18` |
| COMPUTE-SCOPE-400 | `compute-scope-400.named.test.cjs` | `4589ce96` | ✗ x COMPUTE-SCOPE-400: عمود مش موجود → ٤٠٠ مش ٥٠٠ :: undefined · no such column: "foo" - should this be a string literal in single-quotes? ¦ | `527440ff` |
| CONTRACT-NO-CAP-WORD | `contract-no-cap-word-272.test.js` | `1366973a` | ✗ x CONTRACT-NO-CAP-WORD: - مفيش أي صيغة حد للمسؤولية في الستة مصادر :: 16 موضع | `59221c1e` |
| CREDIT-GATE | `credit-gate.named.test.cjs` | `bb2961e5` | ✗ x CREDIT-GATE: ١) الأدمن بيقرا القايمة (٢٠٠) :: 404 مسار غير موجود | `d9a478e3` |
| CREDIT-GATE-REMOVED-UNLOGGED | `credit-gate-removed-unlogged.test.cjs` | `936575ab` | ✗ x CREDIT-GATE-REMOVED-UNLOGGED: وضع البوابة الافتراضي = منع (block) — قرار محمد ٥:١٢ م  warn | `4a56023e` |
| CREDIT-NOTES-SILENT-SKIP | `credit-notes-silent-skip.test.cjs` | `d476191e` | ✗ x CREDIT-NOTES-SILENT-SKIP: server.js بينادي creditnotes.ensure() عند الإقلاع (الجدول بيتعمل) — "" | `4ee06617` |
| CSRF-RENAME ⚠️ | `csrf-rename.named.test.cjs` | `c2a1ebef` | ✗ x CSRF-RENAME: csrf.test.js وقع (1) — Error: Cannot find module '../csrfgate' | `db8729f6` |
| CUSTODY-FAIL-OPEN | `custody-fail-open.named.test.cjs` | `fabe3f33` | ✗ x CUSTODY-FAIL-OPEN: الدالة custConfirmedNow موجودة في public/app.js قبل drvCustConfirm | `da79bf02` |
| DATA-ISTEST-TYPE | `data-istest-type.test.js` | `66d18367` | ✗ x DATA-ISTEST-TYPE: ٤) normTestFlag موجودة | `108d6ccc` |
| DEAD-GUARDS ⚠️ | `dead-guards.test.js` | `8021e5b5` | ✗ x DEAD-GUARDS: dead-guards.test.js وقع (1) — Error: ENOENT: no such file or directory, open '/root/.p2wt/8021e5b5/ops/dead-guards-baseline | `3c866d50` |
| DEAD-GUARDS-NEVER-WIRED | `dead-guards-never-wired.test.cjs` | `f4dabd2a` | ✗ x DEAD-GUARDS-NEVER-WIRED: ownergate.checkTruck بيتنادى من server.js (إنشاء النقلة + تغيير العربية) — 0 | `bd461d5e` |
| DEC-054 | `dec-054.named.test.cjs` | `2dff9302` | ✗ x DEC-054: الكود بيسجل DEC-054 (إلغاء شرط النطاق) | `515fb954` |
| DEF-RADAR-01 | `def-radar-01.named.test.cjs` | `fa77a77b` | ✗ x DEF-RADAR-01: دالة radarFresh موجودة | `75d579ee` |
| DOCSCORE-APPROVE-ID | `docscore-approve-id.test.js` | `41eb2dc4` | ✗ x DOCSCORE-APPROVE-ID: من غير attachment_id → ٤٠٠ :: status 200 {"ok":true,"entity":"trucks","code":"TRK-AP","kind":"توكيل","attachment_id | `4dfbdc47` |
| DOCSCORE-ENFORCE | `docscore-enforce.test.js` | `34212606` | ✗ x DOCSCORE-ENFORCE: licgate.assignMsg متصدّرة :: undefined | `f4c3d52d` |
| DOCSCORE-KINDS | `docscore-kinds.test.js` | `c2a1ebef` | ✗ x DOCSCORE-KINDS: رفع «التوكيل» → بند الملكية ok (١٥٪) :: {"k":"ownership","ar":"إثبات الملكية أو التوكيل","en":"Ownership or power of att | `42a39b23` |
| DUPLICATE-FUNCTION-DEFINITIONS | `duplicate-function-definitions.named.test.cjs` | `74ceb19f` | ✗ x DUPLICATE-FUNCTION-DEFINITIONS: app.js · custodyAckCard متعرّفة 2 مرات — سطور 6513 · 6531 (اللي بتشتغل هي الأخيرة، والباقي كود ميت) | `a3043c49` |
| DWELL-FEE | `dwell-fee-invoice.test.cjs` | `88bc9a30` | ✗ x DWELL-FEE: نقلة قديمة: سطر العطلة القديم (c_det = ٧٠٠) بس  [] | `5a5def61` |
| DWELL-MARKS-NEVER-RECORDED | `dwell-marks-never-recorded.named.test.cjs` | `2a6c0b78` | ✗ x DWELL-MARKS-NEVER-RECORDED: علامة «وصلت للتحميل» اتسجلت على النقلة من مسار السواق  [] | `09afc67e` |
| EASYCASH-FEE-NOT-A-LINE ⚠️ | `easycash-fee-not-a-line.named.test.cjs` | `12b4a005` | ✗ x EASYCASH-FEE-NOT-A-LINE: easykash-fee-line.test.js وقع (1) — TypeError: F.statementLines is not a function | `af7c172b` |
| FM-12 | `fm-12.named.test.cjs` | `2c2f14bd` | ✗ x FM-12: تلات خطوات مرقمة في الفورم — 0 | `d6801eb9` |
| FND-02 | `fnd-02.named.test.cjs` | `2f7d71ee` | ✗ x FND-02: عمود is_test موجود على المشاريع — projects مش فيه is_test | `31f6d6d2` |
| FND-04 | `fnd-04-terms-addr.test.cjs` | `3c06a7e7` | ✗ x FND-04: مفيش __ADDR__ خام في الصفحة | `3373dbde` |
| GATE-BASELINE ⚠️ | `gate-baseline.named.test.cjs` | `35f1c2ec` | ✗ x GATE-BASELINE: predeploy-gate-baseline.test.js وقع (1) — TypeError: G.decideOrder is not a function | `016cac99` |
| GATE-MODES-SETTABLE | `gate-modes-settable.test.js` | `2d18fd3a` | ✗ x GATE-MODES-SETTABLE: move_pay_gate_mode: الكتابة بترجع ٢٠٠ :: status 400 {"error":"مفتاح إعداد غير معروف: move_pay_gate_mode — لم يتغير  | `c2552ef1` |
| GUARDS-FAIL-CLOSED | `guards-fail-closed.test.js` | `6c3152f3` | ✗ x GUARDS-FAIL-CLOSED: guards-fail-closed.test.js وقع (1) — const r = C.supplierPayDecision(() => { throw new Error('boom'); }); | `37eb0633` |
| GUARDS-ZERO-1222 | `guards-zero-1222.named.test.cjs` | `dc3e1827` | ✗ x GUARDS-ZERO-1222: ١) مستخدم بلا دور → صفر صلاحيات + الخطأ اتسجل :: cnt=0 | `9e01dda6` |
| H12-ALLOWS | `h12-allows.named.test.cjs` | `b0d9f899` | ✗ x H12-ALLOWS: roles.allows متصدّرة | `65c87cab` |
| HAZARDOUS-CLIENT-ONLY | `hazardous-client-only.test.js` | `108d6ccc` | ✗ x HAZARDOUS-CLIENT-ONLY: ٩) الحارس موجود في مسارين (إنشاء + تعديل) — 1 | `28d13ab8` |
| HEALTH-FRESH | `health-fresh.test.js` | `3c866d50` | ✗ x HEALTH-FRESH: فيه started_at ISO :: undefined | `c2a1ebef` |
| HEALTH-ORPHANS-OK | `health-orphans-ok.named.test.cjs` | `c10b8612` | ✗ x HEALTH-ORPHANS-OK: ١) مفيش أيتام ⇒ حالة الفحص ok :: up | `32270ba4` |
| HEALTH-ORPHANS-REASON | `health-orphans-reason.test.js` | `4d099c13` | ✗ x HEALTH-ORPHANS-REASON: الاستثناء معلّم err:true | `bed680d9` |
| INFRA-COLD-BOOT-IDLE | `infra-cold-boot-idle.named.test.cjs` | `dc6d633a` | ✗ x INFRA-COLD-BOOT-IDLE: سطر قياس الإقلاع موجود في db.js | `21895fdc` |
| INFRA-DASHAPP-MISSING | `infra-dashapp-missing.named.test.cjs` | `d9418d03` | ✗ x INFRA-DASHAPP-MISSING: الملف موجود — public/dash-app.js مش موجود | `1658cfd0` |
| INFRA-MIGRATE-NOTIF | `infra-migrate-notif.test.js` | `fb729785` | ✗ x INFRA-MIGRATE-NOTIF: أول تحميل لـ notify.js ما طبعش «duplicate column name» — ["policy: duplicate column name: kind","policy: duplicate  | `b7ba8ae3` |
| INFRA-STAGING-NOT-MEASURABLE | `infra-staging-not-measurable.named.test.cjs` | `f8395ad1` | ✗ x INFRA-STAGING-NOT-MEASURABLE: INFRA-STAGING-NOT-MEASURABLE · من غير سر مضبوط التوكن مرفوض :: status 200 | `80346058` |
| KA-ASSIGN-PRIORITY | `ka-assign-priority.test.js` | `fd8acd8a` | ✗ x KA-ASSIGN-PRIORITY: keyaccounts بتصدّر isKey (اللي opsagents.js:395 بيناديها) — isKey مش مصدّرة — النداء هيرمي TypeError ويتبلع في catch | `02f21522` |
| LEGAL-CONTACT-EMAIL-UNIFY | `legal-contact-email-unify.named.test.cjs` | `61ccbd40` | ✗ x LEGAL-CONTACT-EMAIL-UNIFY: templates/legal/privacy.html: فيه لينك info@diziel.com | `f91810b0` |
| LOAD-34 | `load-34.named.test.cjs` | `34db4884` | ✗ x LOAD-34: UJ-VENDOR-14 · بوابة المورد بتعرض التقييم والتجديدات | `9598fbcd` |
| LOGIN-BLOCKS-ON-MAIL-FAILURE | `login-blocks-on-mail-failure.test.cjs` | `fabe3f33` | ✗ x LOGIN-BLOCKS-ON-MAIL-FAILURE: فيه سقف زمني لإرسال كود الدخول — null | `07c4345e` |
| MIGRATIONS-UNGUARDED-ALTER-28 | `migrations-unguarded-alter-28.test.js` | `c57268d3` | ✗ x MIGRATIONS-UNGUARDED-ALTER-28: ج) حماية بهيلبر cols('ops') → محمي :: unguarded · undefined | `5a0dcc3b` |
| MIN-TONS-KEY-TYPO | `min-tons-key-typo.test.js` | `a5cfe462` | ✗ x MIN-TONS-KEY-TYPO: ١) مفيش مفتاح «ترلة» في الافتراضي | `66d18367` |
| MONEY-CATCH-1222 ⚠️ | `money-catch-1222.named.test.cjs` | `03ff53a9` | ✗ x MONEY-CATCH-1222: uj-money-catch.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/03ff53a9/invoicesplit' | `e69162db` |
| MONEY-PATH-NO-CANCEL-FILTER | `money-path-no-cancel-filter.test.cjs` | `659e3ae5` | ✗ x MONEY-PATH-NO-CANCEL-FILTER: liveTrips موجودة في analysis — null | `c228b0e3` |
| MONEY-SLICE-1225 | `money-slice-1225-unset-approval.test.cjs` | `c10b8612` | ✗ x MONEY-SLICE-1225: normalizeOp/dueOfOp مش موجودين — الكوميت 34f0a93 هو اللي ضافهم | `34f0a939` |
| MONITOR-TG-TOKEN-MISSING | `monitor-tg-token-missing.named.test.cjs` | `74ceb19f` | ✗ x MONITOR-TG-TOKEN-MISSING: بند التنبيهات متصدّر من health (_checks.alertsCheck) :: diskCheck,memCheck,dbCheck,filesCheck,backupCheck,proc | `27423ad8` |
| NID-MASK-LIVE | `nid-mask-live.named.test.cjs` | `63072aaa` | ✗ x NID-MASK-LIVE: ١٢) شخص تاني في نفس المستند مقنّع | `3aca1c65` |
| NT-03 ⚠️ | `nt-03.named.test.cjs` | `5608889c` | ✗ x NT-03: uj-nt-notify-policy.test.js وقع (1) — TypeError: N.resolvePriority is not a function | `2911ccfd` |
| OFFERS-EMPTY-PAY-TERMS | `offers-empty-pay-terms.test.cjs` | `5a5def61` | ✗ x OFFERS-EMPTY-PAY-TERMS: البوابة مسجلة باسمها في warngate | `cdc1a3d9` |
| OPTS-VALUES-GUARD | `opts-values-guard.named.test.cjs` | `928480e6` | ✗ x OPTS-VALUES-GUARD: سكريبت الجرد موجود: scripts/opts-values-audit.js | `7f117d7d` |
| ORGTEAM-ROLEKEYS | `orgteam-rolekeys.test.js` | `e39a42eb` | ✗ x ORGTEAM-ROLEKEYS: مفاتيح السواق — ولا مفتاح — متوقع [] · طلع ["request","approve_shipment","accountant","finance_read","accounts"] | `d8af8d5d` |
| ORPHANS-FALSE-WARN | `orphans-false-warn.named.test.cjs` | `2e2bb362` | ✗ x ORPHANS-FALSE-WARN: فحص سليم (صفر أرامل) ⇒ status = ok — جاء: "up" | `67188383` |
| OTP-SILENT-FALSE-SUCCESS | `otp-silent-false-success.test.js` | `597ebd4e` | ✗ x OTP-SILENT-FALSE-SUCCESS: ١) الرد فيه delivery=unavailable :: {"ok":true,"need_email_otp":true,"email":"ot***@gmail.com","cooldown":fals | `b36d7574` |
| OWNER-LOCK-ZERO-AMOUNT | `owner-lock-zero-amount.named.test.cjs` | `e9d5b4a9` | ✗ x OWNER-LOCK-ZERO-AMOUNT: الصرف مرفوض بـNO_SUPPLIER_PRICE (مش «مفيش قفل» العادي) — "OWNER_NOT_LOCKED" | `dd8eacdc` |
| OWNER-RECOVERY-8COLS | `owner-recovery-8cols.named.test.cjs` | `a50109fa` | ✗ x OWNER-RECOVERY-8COLS: (٥) صفحة /recover متاحة من غير تسجيل دخول — 404 | `44d79ffe` |
| PARTIAL-PAYMENT-REJECTED | `partial-payment-rejected.test.cjs` | `9f6ca563` | ✗ x PARTIAL-PAYMENT-REJECTED: الدفعة الجزئية ٤٠٠ من ١٠٠٠ اتقبلت — "المبلغ غير مطابق للمستحق على الطلب: المستحق 1000 ج.م والمبلغ الذي حُوّل 4 | `f34f8888` |
| PASSKEY-AUTOBEGIN-ON-PAGELOAD | `passkey-autobegin-on-pageload.named.test.cjs` | `4e8d9b39` | ✗ x PASSKEY-AUTOBEGIN-ON-PAGELOAD: passkey-no-autobegin.test.js وقع (1) — AssertionError [ERR_ASSERTION]: PASSKEY-AUTOBEGIN: لسه فيه fetchRe | `b7961844` |
| PAY-METHOD-LIST | `pay-method-list.named.test.cjs` | `bcce363d` | ✗ x PAY-METHOD-LIST: موديول paymethod موجود | `8d31c892` |
| PAY-METHODS-FROM-SERVER | `pay-methods-from-server.test.js` | `40922984` | ✗ x PAY-METHODS-FROM-SERVER: الفورم بياخد القايمة من PAY_METHODS() | `c9935546` |
| PAYGATE-EXEMPT-LIST | `paygate-exempt-list.named.test.cjs` | `f9798dc7` | ✗ x PAYGATE-EXEMPT-LIST: مقاول مش معفي — بيدفع — "CLIENT_EXEMPT" | `e4d5838b` |
| PAYPLAN-FAIL-CLOSED | `payplan-fail-closed.named.test.cjs` | `5e4ef9c4` | ✗ x PAYPLAN-FAIL-CLOSED: قراءة الفواتير ناجحة → مفيش خطأ (المسار بيكمّل) — "تعذّر قراءة فواتيرك الآن — جرّب تاني بعد شوية." | `1a8e18cb` |
| PENDING-MSG-ID | `pending-msg-id.named.test.cjs` | `a7869316` | ✗ x PENDING-MSG-ID: doc code shown in the strip | `1d82cca0` |
| PERMS-2-AXLE | `perms-2-axle.named.test.cjs` | `5bf4b5db` | ✗ x PERMS-2-AXLE: محور بحد = ٠: limit_unknown مع سبب واضح — مفيش limit_unknown: {"max":0} | `222f090e` |
| PERMS-3-EXPLICIT | `perms-3-explicit.named.test.cjs` | `3e286947` | ✗ x PERMS-3-EXPLICIT: دور معروف لسه شغال (مفيش انحدار): عميل ومورد ومالك — الأسطول رجع افتراضي بعد PERMS-3 | `5bf4b5db` |
| PLATE-NORMALIZE-AT-WRITE | `plate-normalize-at-write.named.test.cjs` | `6470076c` | ✗ x PLATE-NORMALIZE-AT-WRITE: مش مطابق → زي ما هو: أ ب ج 1234 — "ا ب ج 1234" | `fedd9b1a` |
| PORTAL-PRICE-FIELDS-WRITABLE | `portal-price-fields-writable.test.js` | `c767959b` | ✗ x PORTAL-PRICE-FIELDS-WRITABLE: ١) unit_price اتشال من قايمة البوابة | `659e3ae5` |
| PRAYER-JS-CACHE-NOT-FIXED | `prayer-js-cache-not-fixed.test.cjs` | `9e7f809b` | ✗ x PRAYER-JS-CACHE-NOT-FIXED: PRAYER/TWOFA-CACHE: prayer.js موجود في templates/ (بره الجذر الاستاتيكي) — null | `dc6d633a` |
| PROD-ADDRESS-PHONE-DATA | `prod-address-phone-data.test.js` | `ea266ee5` | ✗ x PROD-ADDRESS-PHONE-DATA: مفيش «واتساب على إيميل» في أي صفحة — public/quote.html | `3d1b792d` |
| PROD-HOME-CANONICAL | `prod-home-canonical.test.js` | `86c0e921` | ✗ x PROD-HOME-CANONICAL: public/index.html: canonical واحد بس في المصدر — 2 | `3dddc571` |
| PROD-INDEX-CANONICAL-DUP | `prod-index-canonical-dup.named.test.cjs` | `86c0e921` | ✗ x PROD-INDEX-CANONICAL-DUP: public/index.html: canonical واحد بس في المصدر — 2 | `3dddc571` |
| PROD-NAME-DISCLAIMER | `prod-name-disclaimer.named.test.cjs` | `e6f2845d` | ✗ x PROD-NAME-DISCLAIMER: صفة الوسيط مذكورة | `ea266ee5` |
| PROD-PERSONAL-PHONE | `prod-personal-phone.test.js` | `6597feb3` | ✗ x PROD-PERSONAL-PHONE: الرقم الشخصي مش موجود في public/ ولا templates/ ولا private/ — public/account-deletion-en.html, public/en/privacy.h | `61ccbd40` |
| PROD-QUOTE-WHATSAPP-EMAIL | `prod-quote-whatsapp-email.named.test.cjs` | `ea266ee5` | ✗ x PROD-QUOTE-WHATSAPP-EMAIL: مفيش «واتساب على إيميل» في أي صفحة — public/quote.html | `3d1b792d` |
| PROD-STATIC-BYPASS-SW-INDEX | `prod-static-bypass-sw-index.test.js` | `4ddd6e4f` | ✗ x PROD-STATIC-BYPASS-SW-INDEX: swcache.js موجود ومصدّر render/version | `86c0e921` |
| PROD-STATIC-LEGAL-BYPASS | `prod-static-legal-bypass.test.js` | `11ec9bd4` | ✗ x PROD-STATIC-LEGAL-BYPASS: public/: مفيش أي HTML فيه __ADDR (الاستاتيكي مالوش حاجة يسربها) — public/account-deletion.html, public/privacy | `4ddd6e4f` |
| PROD-TRAILING-SLASH | `prod-trailing-slash.test.js` | `3509865d` | ✗ x PROD-TRAILING-SLASH: server.js: pth مطبَّع مرة واحدة قبل أي استخدام | `0d2985cd` |
| QG-BACKUP-FOOTPRINT | `qg-backup-footprint.named.test.cjs` | `31cb4bbb` | ✗ x QG-BACKUP-FOOTPRINT: qg-footprint.test.cjs وقع (1) — throw new AssertionError(obj); | `2a56b2a3` |
| REFERRAL-GATE-FAIL-CLOSED | `referral-gate-fail-closed.test.js` | `7a8301eb` | ✗ x REFERRAL-GATE-FAIL-CLOSED: ١) مفيش snapshot → المكافأة blocked للمراجعة (مش مدفوعة) :: {"checked":false,"ok":true} | `6c3152f3` |
| RETENTION-TRACK-90D | `retention-track-90d.named.test.cjs` | `4068a76d` | ✗ x RETENTION-TRACK-90D: OP-DIS عليها نزاع مفتوح → مش مؤهلة :: ["OP-CLOSE","OP-DIS","OP-OLD"] | `093651bc` |
| SCHEMA-CODE-ONLY-TABLES-40 | `schema-code-only-tables-40.test.cjs` | `5a6fea78` | ✗ x SCHEMA-CODE-ONLY-TABLES-40: كل الجداول المطلوبة مكتوبة في schema.sql — ["agent_actions","credit_notes","money_events","knowledge_entries | `2ae75465` |
| SEC-2FA-LEGACY-EXPIRY ⚠️ | `sec-2fa-legacy-expiry.named.test.cjs` | `d8d01a88` | ✗ x SEC-2FA-LEGACY-EXPIRY: crash: TypeError: RC.legacyDeadline is not a function | `e88f2372` |
| SEC-API-HEADERS | `sec-api-headers.named.test.cjs` | `9eaa3aac` | ✗ x SEC-API-HEADERS: رد 200: nosniff موجود :: {"x-dz-gate":"open","x-dz-gate-ip":"10.9.9.9","X-Geo-Status":"skipped","Content-Type":"applica | `bf76a9a1` |
| SEC-BANK-FILTER | `sec-bank-filter.named.test.cjs` | `62761c63` | ✗ x SEC-BANK-FILTER: من غير account → ٤٠٠ :: 200 {"statements":[{"id":2,"account_id":2,"period_from":"2026-12-01","period_to":"2026-12-31"," | `5896b0cd` |
| SEC-FIXES ⚠️ | `sec-fixes.named.test.cjs` | `b6ddc579` | ✗ x SEC-FIXES: TypeError: X.keyAge is not a function | `62761c63` |
| SEC-HTACCESS-INERT | `sec-htaccess-inert.named.test.cjs` | `21895fdc` | ✗ x SEC-HTACCESS-INERT: القاعدة موجودة في server.js | `718bb2e7` |
| SEC-INPUT-LIMITS | `sec-input-limits.named.test.cjs` | `bf76a9a1` | ✗ x SEC-INPUT-LIMITS: المحاولة السادسة من نفس الـIP = 429 :: 400 {"error":"لا يوجد كود فعّال. اطلب كودًا جديدًا من الشركة.","error_en":"Some | `b6ddc579` |
| SEC-REFRESH-REUSE | `sec-refresh-reuse.named.test.cjs` | `a5e3bd74` | ✗ x SEC-REFRESH-REUSE: بعد النافذة → reuse :: {"err":"revoked","user_id":2} | `007b241e` |
| SEC-WEBAUTHN-CLONE ⚠️ | `sec-webauthn-clone.named.test.cjs` | `e88f2372` | ✗ x SEC-WEBAUTHN-CLONE: webauthn-counter.test.js وقع (1) — TypeError: W.counterClone is not a function | `a5e3bd74` |
| SETTINGS-INVALID-1223 | `settings-invalid-1223.named.test.cjs` | `6136647e` | ✗ x SETTINGS-INVALID-1223: settings-invalid-health-1223.test.js وقع (2) — LEGAL_ENFORCE_OFF — مفتاح settings.legal_enforce مش موجود، فبوابة  | `3974ae42` |
| SIGNUP-PENDING-GUARD | `signup-pending-guard.test.js` | `c2a1ebef` | ✗ x SIGNUP-PENDING-GUARD: بوابة معلّقة → منع :: null | `634f288c` |
| SITE-GENERATOR-CANONICAL | `site-generator-canonical.named.test.cjs` | `0d2985cd` | ✗ x SITE-GENERATOR-CANONICAL: الصفحة المرفوعة مطابقة للمولّد: cargo — 6361 vs 6361 | `29b55b6f` |
| SNAPSHOT-TRIP-RATES ⚠️ | `snapshot-trip-rates.named.test.cjs` | `5ea269d3` | ✗ x SNAPSHOT-TRIP-RATES: trip-rates-snapshot.test.js وقع (1) — Error: ENOENT: no such file or directory, open '/root/.p2wt/5ea269d3/migratio | `db1a8f92` |
| SRCREPORT-COUNTS-TEST | `srcreport-counts-test.named.test.cjs` | `c9f39cf9` | ✗ x SRCREPORT-COUNTS-TEST: UJ-MK-09 النقلة التجريبية مش داخلة في مبيعات القناة على برود (srcreport) — النقلة التجريبية مش بتتعدّ — متوقع 1 · | `4fd50d8d` |
| STAFF-ROUTES-404 | `staff-routes-404.test.js` | `544c0bce` | ✗ x STAFF-ROUTES-404: ١) بلوك مسارات الموظف موجود في app.js | `c24269e8` |
| STATIC-DENYLIST | `static-denylist.test.js` | `c10b8612` | ✗ x STATIC-DENYLIST: ١) __dz_deny_test.db = ٤٠٤ :: 200 | `717dfa86` |
| SUPPLIER-PAY-1018-FAIL-CLOSED | `supplier-pay-1018-fail-closed.named.test.cjs` | `6c3152f3` | ✗ x SUPPLIER-PAY-1018-FAIL-CLOSED: guards-fail-closed.test.js وقع (1) — const r = C.supplierPayDecision(() => { throw new Error('boom'); }); | `37eb0633` |
| TEST-ENV-DIR-NAMING | `test-env-dir-naming.test.cjs` | `7ed63bef` | ✗ x TEST-ENV-DIR-NAMING: ~/work/dz-test-* مرفوض (مش مباشرة جوه الهوم) — true | `15282708` |
| TEST-JOBS-DISABLED ⚠️ | `test-jobs-disabled.named.test.cjs` | `7bb5724d` | ✗ x TEST-JOBS-DISABLED: ci-gate.test.js وقع (1) — Error: Cannot find module '../ops/ci-gate.js' | `3885271e` |
| TG-01 | `tg-01-alert-bot.test.js` | `5cb92cf4` | ✗ x TG-01: فيه مرسل واحد للتنبيهات: monitor/tg.js | `19295fb9` |
| TG-02 | `tg-02-watchdog.test.js` | `19295fb9` | ✗ x TG-02: فيه مراقب برّه العملية: monitor/watchdog.js | `b1444d6f` |
| TG-03 | `tg-03-5xx-alert.test.js` | `b1444d6f` | ✗ x TG-03: فيه عدّاد 5xx: monitor/errors.js | `885671a9` |
| TG-04 | `tg-04-sos-telegram.test.js` | `3858f7c9` | ✗ x TG-04: فيه تنبيه استغاثة على غرفة التحكم: sosalarm.js | `af880496` |
| TG-05 | `tg-05-offer-alert.test.js` | `d93cbe62` | ✗ x TG-05: فيه تنبيه طلب جديد: ops/offeralert.js | `f388d824` |
| TG-06 | `tg-06-approvals-digest.test.js` | `75f68dd6` | ✗ x TG-06: فيه ملخص موافقات: ops/approvalsdigest.js | `3228d8f4` |
| TG-07 | `tg-07-backup-weekly.test.js` | `1fd8cd7a` | ✗ x TG-07: فيه رسالة نجاح أسبوعية: ops/backupweekly.js | `d93cbe62` |
| TG-09 | `tg-09-staging-silent.test.js` | `af880496` | ✗ x TG-09: tg.js فيه حارس البيئة | `25f21596` |
| TIER-ARABIC-VS-LATIN | `tier-arabic-vs-latin.named.test.cjs` | `a183c26a` | ✗ x TIER-ARABIC-VS-LATIN: حروف عربية تانية بتفضل زي ما هي (مفيش تحويل بلا دليل) —  — متوقع ب · طلع B | `a9f12eae` |
| TRIP-01 | `trip-01.named.test.cjs` | `5cb92cf4` | ✗ x TRIP-01: trip-stages-isolation.test.js وقع (1) — const err = new Error(message); | `eba2104b` |
| TRIP-10 | `trip-10.test.cjs` | `5981c1a3` | ✗ x TRIP-10: مرحلة ١٠ (تحرك للتسليم) مسموحة للمكتب — [2,4,5,6,7,9,11,12,15] | `6d3c56db` |
| TRIP-15 ⚠️ | `trip-15.named.test.cjs` | `5cb92cf4` | ✗ x TRIP-15: trip-stages-timing.test.js وقع (1) — Error: Cannot find module '../stagetiming' | `eba2104b` |
| TRIP-LAST-SEEN-AGE ⚠️ | `trip-last-seen-age.test.cjs` | `09afc67e` | ✗ x TRIP-LAST-SEEN-AGE: trip-last-seen-age.test.cjs وقع (1) — Error: Cannot find module '../lastseen' | `3fcc72b6` |
| TRIP-MOVES-WITH-NO-PRICE | `trip-moves-with-no-price.test.js` | `af7c172b` | ✗ x TRIP-MOVES-WITH-NO-PRICE: بوابة التحميل مقفولة على نقلة من غير سعر (ok=false) — {"ok":true,"why":"NO_PRICE","mode":"block","required":0, | `237db5e2` |
| TRIP-TIMING ⁑ | `trip-timing.named.test.cjs` | `5981c1a3` | ✗ x TRIP-TIMING: TRIP-10: المكتب يقدر يسجّل «تحرك للتسليم» (١٠) — كان بيرجع ٤٠٠ «مرحلة غير صالحة»  {"ok":false,"status":400,"error":"مرحلة غ | `6d3c56db` |
| TRUCK-TYPE | `truck-type.named.test.cjs` | `e816bfcc` | ✗ x TRUCK-TYPE: موديول trucktype موجود | `72c71277` |
| TWOFA-JS-HTCACHE-RULE-DEAD | `twofa-js-htcache-rule-dead.named.test.cjs` | `9e7f809b` | ✗ x TWOFA-JS-HTCACHE-RULE-DEAD: PRAYER/TWOFA: public/prayer.js اتشال من الجذر الاستاتيكي | `dc6d633a` |
| UI-001 | `ui-001.test.js` | `98b439c3` | ✗ x UI-001: جدول الصفوف الوهمية (DZ_SAMPLE_TBL) اتشال من الكود | `6b208cc7` |
| UI-005 | `ui-005.test.js` | `d59841d7` | ✗ x UI-005: موظف عادي (operations) بيوصل لشاشة #/my2fa | `91245afd` |
| UI-006 | `ui-006.test.js` | `8577827a` | ✗ x UI-006: مفيش is_test:1 ثابت في الطلب | `ec9ae681` |
| UI-007 | `ui-007.test.js` | `ec9ae681` | ✗ x UI-007: القيد الجديد بيبدأ is_test = 0 | `8cb74151` |
| UI-008 | `ui-008.test.js` | `8cb74151` | ✗ x UI-008: قبل الترحيل فيه askConfirm | `ad0ceda7` |
| UI-010 | `ui-010-011-portal-ui.test.js` | `07699c02` | ✗ x UI-010: شريط جانبي واحد بس في البوابة — 2 | `6470076c` |
| UI-011 | `ui-011.named.test.cjs` | `07699c02` | ✗ x UI-011: شريط جانبي واحد بس في البوابة — 2 | `6470076c` |
| UI-014 | `ui-014.test.js` | `1aa1aa45` | ✗ x UI-014: لقينا تعريف podOk وقايمة المراحل المسموح فيها | `f3444413` |
| UI-015 | `ui-015.test.js` | `f3444413` | ✗ x UI-015: tripView بترجّع load_photos | `a8d42e49` |
| UI-016 | `ui-016.test.js` | `a8d42e49` | ✗ x UI-016: الواجهة مبقتش تنادي driver/incident | `c5947d24` |
| UI-017 | `ui-017.test.js` | `c5947d24` | ✗ x UI-017: المسار driver/arrive-load بقى موجود على السيرفر | `d59841d7` |
| UI-021 | `ui-021.named.test.cjs` | `9f58563c` | ✗ x UI-021: UI-022: مفيش سعر «مثال معلن» مكتوب بالإيد في الحاسبة — "مثال معلن: القاهرة ← أسيوط · 400 كم / 30 طن = 23,250 جنيه (قبل الضريب" | `41acb0dd` |
| UI-022 | `ui-022.test.cjs` | `9f58563c` | ✗ x UI-022: مفيش سعر «مثال معلن» مكتوب بالإيد في الحاسبة — "مثال معلن: القاهرة ← أسيوط · 400 كم / 30 طن = 23,250 جنيه (قبل الضريب" | `41acb0dd` |
| UI-023 | `ui-023.test.cjs` | `41acb0dd` | ✗ x UI-023: بلوك كود التحقق موجود في الصفحة — null | `a2d5d493` |
| UI-034 | `ui-034.test.js` | `f68983ec` | ✗ x UI-034: modal() بترجّع العنصر | `4e9cdeb4` |
| UI-053 | `ui-053.test.js` | `fabe3f33` | ✗ x UI-053: مفيش نداء ذاتي dzErrOf(j) ? dzErrOf(j) في أي ملف — agent-join.js · assistant-voice.js · control.js · convo.js · demobanner.js ·  | `487d7f3e` |
| UI-064 | `ui-064.test.js` | `0d9d5e56` | ✗ x UI-064: عقدة خطأ واحدة مبنية على pageData.err | `4a65cb35` |
| UI-077 | `ui-077.named.test.cjs` | `c61a6327` | ✗ x UI-077: التأكيد بيحصل في المحاولة الأولى بس | `a11f4f83` |
| UI-079 | `ui-079.test.js` | `4a65cb35` | ✗ x UI-079: رسالة الرفع عنصر att-msg مش small.muted | `cbb51837` |
| UI-080 | `ui-080.test.js` | `6bd4f1c3` | ✗ x UI-080: ربط العربيات — تفويض المدير من قايمة الأطراف | `8bd20d06` |
| UI-086 | `ui-086-optruck.test.js` | `8286e021` | ✗ x UI-086: ui-086-optruck.test.js وقع (1) — 1 !== 0 | `a0262676` |
| UI-098 | `ui-098.named.test.cjs` | `c9c0e78a` | ✗ x UI-098: (٢) ومعاه نص جاهز للعرض «14٪» من pct.js | `a50109fa` |
| UI-100 | `ui-100.test.js` | `6f62231c` | ✗ x UI-100: تحميل القايمة بيراجع r.ok وبيسجّل سبب الفشل | `71ea203b` |
| UI-109 | `ui-109.test.js` | `71ea203b` | ✗ x UI-109: في متغيّر سبب فشل للتحميل | `34374d4f` |
| UI-117 | `ui-117-collect-confirm.test.js` | `309a062f` | ✗ x UI-117: ui-117-collect-confirm.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-117: الحفظ من غير تأكيد | `29dded78` |
| UI-119 | `ui-119-agent-wa-confirm.test.js` | `faed425e` | ✗ x UI-119: ui-119-agent-wa-confirm.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-119: إرسال الطابور من غير تأكيد | `dfdc7e97` |
| UI-124 ⚠️ | `ui-124-price-accept.test.js` | `b6650fe5` | ✗ x UI-124: ui-124-price-accept.test.js وقع (1) — Error: Cannot find module '../pricingstate' | `c38ccb6e` |
| UI-131 | `ui-131.named.test.cjs` | `dd8eacdc` | ✗ x UI-131: تاريخ التحميل منتقي تاريخ (type=date) | `7838b1fe` |
| UI-139 | `ui-139.test.js` | `34374d4f` | ✗ x UI-139: مفيش وعد «هتتسجل رصيد ليك» في رسالة الواجهة | `950bc65a` |
| UI-150 | `ui-150-driverdocs.test.js` | `5947b584` | ✗ x UI-150: ui-150-driverdocs.test.js وقع (1) — ui-150-driverdocs: FAIL — UI-150: المستند المطلوب مش ظاهر: رخصة قيادة | `ed3f51ca` |
| UI-152 ⚠️ | `ui-152.named.test.cjs` | `74ceb19f` | ✗ x UI-152: upload-limit-20mb.test.js وقع (1) — Error: Cannot find module '../uploadlimits' | `95090fa4` |
| UI-161 | `ui-161.named.test.cjs` | `75d579ee` | ✗ x UI-161: فيه مؤشر تحميل بيرسم قبل أي طلب | `01ec5f68` |
| UI-170 | `ui-170-join-consent.test.js` | `dfdc7e97` | ✗ x UI-170: ui-170-join-consent.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-170: الصفحة مش بتقول للمورد إزاي هيدخل | `531440b8` |
| UI-183 | `ui-183-widget-above-dock.test.js` | `29dded78` | ✗ x UI-183: ui-183-widget-above-dock.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-183: مفيش قاعدة 900px ترفع الزرار | `420c72cf` |
| UI-190 | `ui-190.named.test.cjs` | `a0262676` | ✗ x UI-190: ui-319-190-brand-and-rfq.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-319: «Diesel» لسه في verify.html | `77592006` |
| UI-205 | `ui-205-privacy-consent.test.js` | `3f4cd144` | ✗ x UI-205: ui-205-privacy-consent.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-205: quote.html مفيهوش لينك سياسة الخصوصية | `571f488c` |
| UI-206 | `ui-206-join-xss.test.js` | `3ffdff29` | ✗ x UI-206: ui-206-join-xss.test.js وقع (1) — ui-206-join-xss: FAIL — UI-206: الحملة دخلت innerHTML — XSS لسه موجود | `5947b584` |
| UI-207 ⚠️ | `ui-207.named.test.cjs` | `84ebd3dc` | ✗ x UI-207: 11b-ui-207-share-link.test.js وقع (1) — Error: Cannot find module '../sharelink' | `f813ad76` |
| UI-208 | `ui-208-guide-links.test.js` | `77592006` | ✗ x UI-208: ui-208-guide-links.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-208: لينك /ar/apps لسه موجود | `3f4cd144` |
| UI-230 | `ui-230.named.test.cjs` | `27beea90` | ✗ x UI-230: مكان تمرير القايمة بيتقرا قبل shell() | `2af23784` |
| UI-241 | `ui-241.named.test.cjs` | `4f353057` | ✗ x UI-241: فيه مؤشر تحميل | `27beea90` |
| UI-253 | `ui-253.named.test.cjs` | `f813ad76` | ✗ x UI-253: التحديد الجماعي بيشتغل على status لما مفيش stage | `4f353057` |
| UI-254 | `ui-254.named.test.cjs` | `95e72b7b` | ✗ x UI-254: دالة حساب التأخير موجودة | `870ff909` |
| UI-279 | `ui-279.named.test.cjs` | `5d42523a` | ✗ x UI-279: الزرار بيقول «بيتحفظ…» أثناء الإرسال | `c61a6327` |
| UI-294 | `ui-294.named.test.cjs` | `7838b1fe` | ✗ x UI-294: ntfStart مابقاش بينادي pushAuto() أوتوماتيك | `5d42523a` |
| UI-319 | `ui-319-190-brand-and-rfq.test.js` | `a0262676` | ✗ x UI-319: ui-319-190-brand-and-rfq.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-319: «Diesel» لسه في verify.html | `77592006` |
| UI-329 | `ui-329-report-page.test.js` | `ed3f51ca` | ✗ x UI-329: ui-329-report-page.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-329: رقم الشرطة 122 مش موجود بشكل صحيح | `5afaee3e` |
| UI-330 | `ui-330-widget-form.test.js` | `5afaee3e` | ✗ x UI-330: ui-330-widget-form.test.js وقع (1) — AssertionError [ERR_ASSERTION]: UI-330: خانة الاسم مالهاش aria-label | `8286e021` |
| UJ-ADMIN-06 ⚠️ | `uj-admin-06.test.js` | `11ff9503` | ✗ x UJ-ADMIN-06: uj-admin-06.test.js وقع (1) — Error: Cannot find module '../secplatforms' | `0dbba9fa` |
| UJ-ADMIN-09 | `uj-admin-09.test.js` | `0dbba9fa` | ✗ x UJ-ADMIN-09: الراوت موجود وبيرجّع خطة التصفير (dry run) للمالك/الأدمن — الرد: 404 {"error":"مسار غير موجود","error_en":"Route not found" | `51a0ffae` |
| UJ-ADS-4 ⚠️ | `uj-ads-4.named.test.cjs` | `707edd6c` | ✗ x UJ-ADS-4: uj-ads4-mk05-campaign.test.js وقع (1) — Error: Cannot find module '../campaignattr' | `29b96914` |
| UJ-AG-01 | `uj-ag-01.test.js` | `1658cfd0` | ✗ x UJ-AG-01: التقرير بيرجّع رقم الأقساط لكل عميل وإجمالي — العميل مش في التقرير | `df19dea8` |
| UJ-AQC-1 ⚠️ ⁑ | `uj-aqc-1.named.test.cjs` | `707edd6c` | ✗ x UJ-AQC-1: uj-ads4-mk05-campaign.test.js وقع (1) — Error: Cannot find module '../campaignattr' | `29b96914` |
| UJ-AQC-4 | `uj-aqc-4.named.test.cjs` | `de0d77e3` | ✗ x UJ-AQC-4: UJ-AQC-4 زرار التحويل موجود في شاشة الفرص — نافذة التحويل مش موجودة | `55547c0f` |
| UJ-AQC-6 | `uj-aqc-6-acq-cost-wired.test.cjs` | `9b459b04` | ✗ x UJ-AQC-6: server.js فعلًا بينادي acqcost.route  مش متوصل | `ea561a2c` |
| UJ-AR-06 | `uj-ar-06.named.test.cjs` | `6b9c387b` | ✗ x UJ-AR-06: UJ-NOTIF-06: قايمة المستندات المحكومة (رخصة · رقم قومي · توكيل …) — null | `8844dc31` |
| UJ-AUTH-07 | `uj-auth-07-portal-email.test.js` | `f480fef3` | ✗ x UJ-AUTH-07: onboard: حارس الإيميل قبل التحويل لبوابة | `1252c578` |
| UJ-CHAT-CLOSE | `uj-chat-close.named.test.cjs` | `a81bb3c1` | ✗ x UJ-CHAT-CLOSE: العميل ما يقدرش يبعت بعد إقفال النقلة — null | `fcfe5ddb` |
| UJ-CHAT-ORPHANS ⚠️ | `uj-chat-orphans.test.js` | `fcfe5ddb` | ✗ x UJ-CHAT-ORPHANS: uj-chat-orphans.test.js وقع (1) — TypeError: CH.cleanupOrphans is not a function | `597b0f6b` |
| UJ-CLAIM-01 | `uj-claim-01.test.cjs` | `13cfbd3d` | ✗ x UJ-CLAIM-01: ensure() رجّعت الجدول بعد ما مشي (مش معتمدة على الذاكرة) — false | `4909ef21` |
| UJ-CLIENT-06 | `uj-client-06-partner-preview-deliver-by.test.js` | `8ddfea9e` | ✗ x UJ-CLIENT-06: الشيم معلّم بكود البند | `4ed0c2e3` |
| UJ-CLOSE-03 ⚠️ | `uj-close-03.named.test.cjs` | `db3995de` | ✗ x UJ-CLOSE-03: claimstore.test.cjs وقع (1) — Error: Cannot find module '../claimstore' | `1e063ae6` |
| UJ-CLOSE-03-2 ⚠️ ⁑ | `uj-close-03-2.named.test.cjs` | `380b1ef3` | ✗ x UJ-CLOSE-03-2: uj-price-12.test.cjs وقع (1) — TypeError: FU.syncQuotes is not a function | `9de4664e` |
| UJ-CLOSE-04-2 ⚠️ | `uj-close-04-2.named.test.cjs` | `4550fac3` | ✗ x UJ-CLOSE-04-2: closedocs.test.cjs وقع (1) — Error: Cannot find module '../closedocs' | `a8b025b2` |
| UJ-CLOSE-05 | `uj-close-05-client-approve.test.js` | `e6ab9d60` | ✗ x UJ-CLOSE-05: settle-ok: 200 ورد فيه «مقفولة بموافقة العميل» | `00ec3319` |
| UJ-CLOSE-05-1 | `uj-close-05-1-close-screen.test.js` | `00ec3319` | ✗ x UJ-CLOSE-05-1: portal: بلوك موافقة الإقفال موجود في تفاصيل النقلة | `f480fef3` |
| UJ-CLOSE-05-1-FACTS | `uj-close-05-1-facts-sharp.test.js` | `20dca712` | ✗ x UJ-CLOSE-05-1-FACTS: closeFacts موجودة في public/app.js | `40922984` |
| UJ-CLOSE-06-1 | `uj-close-06-1-operations-cannot-close.test.cjs` | `c2050f23` | ✗ x UJ-CLOSE-06-1: الدور بيرجع 403 على القفل المالي من الـAPI  — status=400 body={"error":"هذا الإجراء حساس: اكتب كلمة مرور حسابك للتأكيد.", | `4982e9ca` |
| UJ-CLOSE-08 | `uj-close-08-client-notified.test.js` | `0eabf399` | ✗ x UJ-CLOSE-08: العميل وصله إشعار واحد عند الإقفال — 0 | `98db4d6a` |
| UJ-CN-01 ⚠️ | `uj-cn-01-creditnotes.test.js` | `6e6bb8f3` | ✗ x UJ-CN-01: uj-cn-01-creditnotes.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/6e6bb8f3/public/creditnotes-ui.js' | `6e1337b7` |
| UJ-CORE-03 | `uj-core-03.named.test.cjs` | `464f1f33` | ✗ x UJ-CORE-03: تصدير العمليات Excel بيرد 200 — "404 {\"error\":\"مسار غير موجود\",\"error_en\":\"Route not found\"}" | `cf78e5a2` |
| UJ-CP-11 | `uj-cp-11.named.test.cjs` | `a172fcdf` | ✗ x UJ-CP-11: المحاسب يفتح تقرير التعويضات الشهري (200) — "404 {\"error\":\"المطالبة غير موجودة\",\"error_en\":\"Something went wrong. Try a | `a9bf1ae1` |
| UJ-CP-6.1 | `uj-cp-6-1.named.test.cjs` | `b086f622` | ✗ x UJ-CP-6.1: ٤) compute.js بيدخل الإشعارات في عرض الدفتر بوسم _credit_note | `e9547ede` |
| UJ-CS-SAT-INVITE | `uj-cs-sat-invite.named.test.cjs` | `3167a957` | ✗ x UJ-CS-SAT-INVITE: التذكرة ليها مالك تلقائي — | `59a27134` |
| UJ-CS-SCORECARD ⚠️ | `uj-cs-scorecard.test.js` | `597b0f6b` | ✗ x UJ-CS-SCORECARD: uj-cs-scorecard.test.js وقع (1) — TypeError: CS.scorecard is not a function | `047fe9c8` |
| UJ-CS-TICKET-OWNER | `uj-cs-ticket-owner.named.test.cjs` | `3167a957` | ✗ x UJ-CS-TICKET-OWNER: التذكرة ليها مالك تلقائي — | `59a27134` |
| UJ-CT-03 ⚠️ | `uj-ct-03.named.test.cjs` | `03875307` | ✗ x UJ-CT-03: uj-ct03-contract-sign.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/03875307/contractsign' | `8fd4cf34` |
| UJ-CT-07 ⚠️ | `uj-ct-07.named.test.cjs` | `8cf4563d` | ✗ x UJ-CT-07: uj-ct07-contract-archive.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/8cf4563d/contractarchive' | `35fa8182` |
| UJ-CT-09 ⚠️ | `uj-ct-09.named.test.cjs` | `35fa8182` | ✗ x UJ-CT-09: uj-ct09-contract-expiry.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/35fa8182/contractexpiry' | `599d07f4` |
| UJ-CUSTODY ⚠️ | `uj-custody.named.test.cjs` | `0efd4570` | ✗ x UJ-CUSTODY: uj-disp-11-10.test.cjs وقع (1) — Error: Cannot find module '../incidentscen' | `d443d695` |
| UJ-DEP-11 ⚠️ | `uj-dep-11.test.cjs` | `03875307` | ✗ x UJ-DEP-11: uj-dep-11.test.cjs وقع (1) — Error: Cannot find module '../quotecmp' | `7af300b9` |
| UJ-DEP-22 | `uj-dep-22.named.test.cjs` | `fb90169d` | ✗ x UJ-DEP-22: UJ-DEP-22 الشاشة موجودة ومتركّبة (ملف + راوتر + تحميل + صلاحية) — الشاشة مش في القايمة | `cadffd4a` |
| UJ-DEP-24 ⚠️ ⁑ | `uj-dep-24.named.test.cjs` | `03875307` | ✗ x UJ-DEP-24: 288-policy-options.test.js وقع (1) — Error: Cannot find module '../poldeliv' | `e3dc9cb8` |
| UJ-DEP-26-MOVE-WIRING | `uj-dep-26-move-wiring-behavior.test.js` | `38aa8bb0` | ✗ x UJ-DEP-26-MOVE-WIRING: بوابة التحميل (٨) متوصلة في المسارين  1 | `bee060bc` |
| UJ-DEP-27 | `uj-dep-27-move-gate.test.js` | `4c41a93f` | ✗ x UJ-DEP-27: ٠) البوابة مبنية كدوال مصدّرة (moveGate · moveReadyOf · moveGateSince) | `f68b055f` |
| UJ-DEP-27-1 ⚠️ | `uj-dep-27-1-client-approval.test.js` | `0751bc83` | ✗ x UJ-DEP-27-1: تحميل clientapprove فشل: Cannot find module '/root/.p2wt/0751bc83/clientapprove' | `4c41a93f` |
| UJ-DEP-29 | `uj-dep-29-deposit-receipt.test.js` | `182fe3b7` | ✗ x UJ-DEP-29: ١١) pickable مش موجود — الشاشة هتفضل تفلتر في المتصفح وحركات قديمة مش هتظهر | `bf13f7f7` |
| UJ-DEP-31 | `uj-dep-31.named.test.cjs` | `bf13f7f7` | ✗ x UJ-DEP-31: UJ-DEP-31 · الدورة بترجّع عدد المولّد مش المرسل — {"ok":true,"scanned":2,"sent":0,"skipped":2,"no_client_account":0} | `c8ad8477` |
| UJ-DEPR-01 ⚠️ | `uj-depr-01-deposit-receipts-behavior.test.js` | `d7df1da0` | ✗ x UJ-DEPR-01: uj-depr-01-deposit-receipts-behavior.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/d7df1da0/public/depositreceipt | `0991ba14` |
| UJ-DISP-07-1 ⚠️ | `uj-disp-07-1.named.test.cjs` | `4a6ecede` | ✗ x UJ-DISP-07-1: ujmisc-soc-vid.test.js وقع (1) — Error: Cannot find module '../socialauto' | `93849b60` |
| UJ-DISP-10-1 ⚠️ | `uj-disp-10-1.test.cjs` | `4550fac3` | ✗ x UJ-DISP-10-1: مراجعة الإقفال موجودة (closedocs.review) — "Cannot find module '../closedocs'\nRequire stack:\n- /root/.p2wt/4550fac3/test | `a8b025b2` |
| UJ-DISP-11-2 | `uj-disp-11-2.test.js` | `83409d8c` | ✗ x UJ-DISP-11-2: /api/meta بيرجّع النوع بالنص «حادث مروري» — «حادث مروري» مش في الأنواع: حادث · عطل · تلف بضاعة · تأخير · نزاع مالي · شكوى  | `3c30f23c` |
| UJ-DISP-11-3 | `uj-disp-11-3.named.test.cjs` | `a314718e` | ✗ x UJ-DISP-11-3: UJ-DISP-11-3 «عطل» نوع في قايمة الأنواع الافتراضية وبيوصل لقايمة محفوظة قديمة — النوع «عطل» مش في الافتراضي | `380b1ef3` |
| UJ-DISP-13 ⚠️ | `uj-disp-13.test.cjs` | `3714dc9e` | ✗ x UJ-DISP-13: موديول دليل الاستجابة موجود — "Cannot find module '../disputeguide'\nRequire stack:\n- /root/.p2wt/3714dc9e/test/uj-disp-13. | `1b3a0297` |
| UJ-DISP-LINK-01 | `uj-disp-link-01-incident-trip-link.test.cjs` | `5f46effe` | ✗ x UJ-DISP-LINK-01: ربط النزاع بنقلة موجودة بيعدي حتى لو الموظف مش شايفها — النقلة (إن وجدت): الكود OP-2026-129001 غير موجود | `bf436d0a` |
| UJ-DOCS-02 | `uj-docs-02-delete-locked.test.cjs` | `2cdbd4ed` | ✗ x UJ-DOCS-02: حذف مستند كأدمن بيترفض بـ403 — عدّى من غير رفض | `537e9c54` |
| UJ-DUP-FUNCTIONS | `uj-dup-functions.test.js` | `1dc8f58b` | ✗ x UJ-DUP-FUNCTIONS: مفيش تعريف مكرر جديد برّه خط الأساس — doccenter.js:esc×2 | `bd7937c4` |
| UJ-EXPS-8 | `uj-exps-8.test.cjs` | `f93254ad` | ✗ x UJ-EXPS-8: قراءة المصروف بالكود ما بترميش خطأ SQL (مفيش «1=1AND») — "unrecognized token: \"1AND\"" | `ecff7ce5` |
| UJ-FIN-AUDIT-SCHEMA | `uj-fin-audit-schema.test.js` | `894b77ee` | ✗ x UJ-FIN-AUDIT-SCHEMA: ١) ensure() مابترميش لما فيه جداول لسه مااتعملتش — fin-audit-schema: فشل 44 من 50 — CREATE TRIGGER IF NOT EXISTS fi | `ba6c48d3` |
| UJ-FU-01 ⚠️ | `uj-fu-01.named.test.cjs` | `8818195f` | ✗ x UJ-FU-01: uj-followups-contact-log.test.js وقع (1) — TypeError: FU.ensureLog is not a function | `3167a957` |
| UJ-GEO-7 ⚠️ | `uj-geo-7.test.cjs` | `1e063ae6` | ✗ x UJ-GEO-7: موديول القياس موجود وفيه measure — "Cannot find module '../speed'\nRequire stack:\n- /root/.p2wt/1e063ae6/test/uj-geo-7.test.c | `9ef6c8ed` |
| UJ-GRW-01 | `uj-grw-01-growth-tab.test.js` | `5818b1e9` | ✗ x UJ-GRW-01: (١) كل بلوك بينادي money() عرّفه بنفسه — مفيش متغير حر — [object Object] | `3c3666c4` |
| UJ-GUARD-NOUSER | `uj-guard-nouser.test.js` | `b36d7574` | ✗ x UJ-GUARD-NOUSER: ١) مجهول على شاشة caps POST = رفض :: null | `9e0bc87f` |
| UJ-HR-4 | `uj-hr-4.test.js` | `16e5ac31` | ✗ x UJ-HR-4: عمود البدل موجود على جدول الرواتب وكشف المرتب — hr_pay مش فيه allowance | `11ff9503` |
| UJ-ILM-01 ⚠️ | `uj-ilm-01.test.js` | `df19dea8` | ✗ x UJ-ILM-01: uj-ilm-01.test.js وقع (1) — Error: Cannot find module '../installmode' | `cdda9490` |
| UJ-LEDGER-PAGE | `uj-ledger-page.test.js` | `172f3fca` | ✗ x UJ-LEDGER-PAGE: سقف التصدير: فوق ٥٠ ألف صف = ٤١٣ ورسالة تضييق الفترة (مش تعليق السيرفر) — مفيش سقف | `56b04dc6` |
| UJ-LEDGER-TB | `uj-ledger-tb.test.js` | `b6e1e0d6` | ✗ x UJ-LEDGER-TB: ٠) trialBalance موجودة (على الكود القديم مش موجودة) | `963c44e8` |
| UJ-LEGAL-DATE-01 ⁑ | `uj-legal-date-01.named.test.cjs` | `30cf3e6c` | ✗ x UJ-LEGAL-DATE-01: بيفشل لو مفيش بند/رابط حذف الحساب (متطلب جوجل بلاي) | `6d492936` |
| UJ-LEGAL-DELETE-LINK-01 ⁑ | `uj-legal-delete-link-01.named.test.cjs` | `30cf3e6c` | ✗ x UJ-LEGAL-DELETE-LINK-01: بيفشل لو مفيش بند/رابط حذف الحساب (متطلب جوجل بلاي) | `6d492936` |
| UJ-LEGAL-NAME-01 ⁑ | `uj-legal-name-01.named.test.cjs` | `30cf3e6c` | ✗ x UJ-LEGAL-NAME-01: بيفشل لو مفيش بند/رابط حذف الحساب (متطلب جوجل بلاي) | `6d492936` |
| UJ-LOAD-30 ⚠️ | `uj-load-30.test.cjs` | `7890825a` | ✗ x UJ-LOAD-30: uj-load-30.test.cjs وقع (1) — Error: Cannot find module '../weightdeficit' | `5b0339d8` |
| UJ-LOAD-33 | `uj-load-33.named.test.cjs` | `e39a42eb` | ✗ x UJ-LOAD-33: العميل يقدر يبلّغ على رحلته هو — 404 | `0ac3a153` |
| UJ-LOAD-35 ⚠️ | `uj-load-35.test.js` | `c20f05d3` | ✗ x UJ-LOAD-35: uj-load-35.test.js وقع (1) — Error: Cannot find module '../latepenalty' | `b2a7c531` |
| UJ-LOAD-36 ⚠️ | `uj-load-36.test.cjs` | `5b0339d8` | ✗ x UJ-LOAD-36: uj-load-36.test.cjs وقع (1) — Error: Cannot find module '../noproof' | `e5f146b9` |
| UJ-MGR-2 | `uj-mgr-2.test.js` | `ac35f064` | ✗ x UJ-MGR-2: الصفحة بتنادي manager/reports بالفترة — الصفحة مش بتنادي التقرير | `248a64e4` |
| UJ-MGR-6 | `uj-mgr-6.test.js` | `248a64e4` | ✗ x UJ-MGR-6: الصفحة فيها قسم متابعة بينادي manager/team — مفيش جدول متابعة في الصفحة | `279641eb` |
| UJ-MGR-8 | `uj-mgr-8.test.js` | `279641eb` | ✗ x UJ-MGR-8: المفوَّض بيعتمد سجل جوه السقف — الرد: 403 {"error":"الموافقات للإدارة ومديري الأقسام","error_en":"Something went wrong. Try ag | `49ac1c9d` |
| UJ-MK-09 ⚠️ ⁑ | `uj-mk-09.named.test.cjs` | `707edd6c` | ✗ x UJ-MK-09: uj-ads4-mk05-campaign.test.js وقع (1) — Error: Cannot find module '../campaignattr' | `29b96914` |
| UJ-MKT-8 ⚠️ | `uj-mkt-8.test.cjs` | `dbf1f391` | ✗ x UJ-MKT-8: موديول صفحة الحملة موجود — "Cannot find module '../campaignpage'\nRequire stack:\n- /root/.p2wt/dbf1f391/test/uj-mkt-8.test.cj | `7f59b722` |
| UJ-MON-STALE | `uj-mon-stale.test.js` | `66415a09` | ✗ x UJ-MON-STALE: صيغة الجمع العربية صح — ["3 دقيقة","2 دقيقة","4 ساعة"] | `2afdc318` |
| UJ-MON-STATUS ⚠️ | `uj-mon-status.test.js` | `90b780dd` | ✗ x UJ-MON-STATUS: uj-mon-status.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/90b780dd/public/monitorstatus-ui.js' | `a63d1a36` |
| UJ-MONEY-04 | `uj-money-04-dq-triggers.test.js` | `43f09866` | ✗ x UJ-MONEY-04: السكربت بيقبل --dry-run صريح | `ec68e554` |
| UJ-MONEY-EV-01 | `uj-money-ev-01-reopen-voids-stage.test.js` | `96cfb70f` | ✗ x UJ-MONEY-EV-01: ٣) حدث القفل (١٥) اتلغى void=1 بعد إعادة الفتح — 0 | `8c2f1c82` |
| UJ-NAV-GROUPS | `uj-nav-groups.test.js` | `81492e11` | ✗ x UJ-NAV-GROUPS: monitorstatus: جروبه «الحسابات» مش «النظام» | `06252b95` |
| UJ-NEW-02 ⚠️ | `uj-new-02-dunning-timer.test.js` | `f953196d` | ✗ x UJ-NEW-02: تحميل payremindtick فشل: Cannot find module '../payremindtick' | `70d55c34` |
| UJ-NOTIF-06 | `uj-notif-06.test.cjs` | `6b9c387b` | ✗ x UJ-NOTIF-06: قايمة المستندات المحكومة (رخصة · رقم قومي · توكيل …) — null | `8844dc31` |
| UJ-NOTIF-08 | `uj-notif-08-quote-client.test.js` | `9088d96a` | ✗ x UJ-NOTIF-08: اتسجل في التدقيق: notify_skipped_no_recipients — 0 | `8818195f` |
| UJ-NOTIF-CENTER | `uj-notif-center.test.js` | `d3400646` | ✗ x UJ-NOTIF-CENTER: uj-notif-center.test.js وقع (1) — TypeError: Cannot read properties of undefined (reading 'length') | `db2fdb79` |
| UJ-NOTIF-DEEP ⚠️ | `uj-notif-deep-link.test.js` | `73d51e34` | ✗ x UJ-NOTIF-DEEP: uj-notif-deep-link.test.js وقع (1) — TypeError: N.openTarget is not a function | `b4a7b110` |
| UJ-NOTIF-SOS | `uj-notif-sos.test.js` | `478443a8` | ✗ x UJ-NOTIF-SOS: الاستغاثة أولويتها مستعجل دايمًا — {"priority":"normal","key":"other","via":"default"} | `d3400646` |
| UJ-NOTIF-TYPE | `uj-notif-type.named.test.cjs` | `4c702596` | ✗ x UJ-NOTIF-TYPE: portal.js فيه الهيلبر _notifyTyped | `fe349928` |
| UJ-NOTIF-TYPED ⚠️ | `uj-notif-typed.test.js` | `db2fdb79` | ✗ x UJ-NOTIF-TYPED: uj-notif-typed.test.js وقع (1) — Error: ENOENT: no such file or directory, open '/root/.p2wt/db2fdb79/test/notif-typed-e | `b263348b` |
| UJ-NOTIF-TYPES | `uj-notif-types.named.test.cjs` | `047fe9c8` | ✗ x UJ-NOTIF-TYPES: كل نداء إشعار ليه نوع (type أو kind) — accessreview.js:65 · accountdel.js:87 · activity.js:27 · adminpw.js:152 · agent.j | `478443a8` |
| UJ-NT-01 | `uj-nt-01.named.test.cjs` | `5fec46d2` | ✗ x UJ-NT-01: المفتاح notif_priority في KNOWN — 2135 | `0eabf399` |
| UJ-NT-02 ⚠️ | `uj-nt-02.named.test.cjs` | `d376fcd6` | ✗ x UJ-NT-02: notiftypes.test.cjs وقع (1) — Error: Cannot find module '../notiftypes' | `76d273a1` |
| UJ-NT-03 | `uj-nt-03.named.test.cjs` | `5fec46d2` | ✗ x UJ-NT-03: المفتاح notif_priority في KNOWN — 2135 | `0eabf399` |
| UJ-NT-03-F1 | `uj-nt-03-f1-priority-keys.test.js` | `1cc67f92` | ✗ x UJ-NT-03-F1: صفر إشعارات بلا مفتاح — unkeyed=undefined من 5 | `de2a1bf9` |
| UJ-NT-04 | `uj-nt-04.test.cjs` | `5fec46d2` | ✗ x UJ-NT-04: المفتاح notif_priority مقبول في إعدادات الـAPI (KNOWN) — null | `0eabf399` |
| UJ-NT-05 | `uj-nt-05-trip-stage-prefs.test.js` | `de2a1bf9` | ✗ x UJ-NT-05: الإشعار متسجل بنوع stage ومرجع النقلة — ¦¦ | `5fec46d2` |
| UJ-NT-07 | `uj-nt-07.named.test.cjs` | `5fec46d2` | ✗ x UJ-NT-07: المفتاح notif_priority في KNOWN — 2135 | `0eabf399` |
| UJ-NT-SCREENS | `uj-nt-screens.test.js` | `044bf354` | ✗ x UJ-NT-SCREENS: بانل الإشعارات موجود في شاشة الإعدادات — الدالة مش موجودة | `011de96a` |
| UJ-OFF-10 ⚠️ | `uj-off-10.test.js` | `39415c39` | ✗ x UJ-OFF-10: uj-off-10.test.js وقع (1) — Error: Cannot find module '../companydocs' | `35bf3c22` |
| UJ-OPS-12 | `uj-ops-12.test.js` | `5cb92cf4` | ✗ x UJ-OPS-12: الأوبريشن بيشوف شاشة «التحصيل» — شرط مش متحقق | `9eaac2f2` |
| UJ-OPS-TF-PRESERVE | `uj-ops-tf-preserve.test.js` | `ed5e04e4` | ✗ x UJ-OPS-TF-PRESERVE: البلوك بيحفظ القيم قبل replaceChildren ويرجّعها بعد البناء (tfKeep · tfPut) — {"tfKeep":false,"tfPut":false} | `357de906` |
| UJ-ORDER-13 ⚠️ | `uj-order-13.named.test.cjs` | `03875307` | ✗ x UJ-ORDER-13: 288-policy-options.test.js وقع (1) — Error: Cannot find module '../poldeliv' | `e3dc9cb8` |
| UJ-ORDER-19-FORM-HARNESS | `uj-order-19-form-harness.test.js` | `5fbdee90` | ✗ x UJ-ORDER-19-FORM-HARNESS: ١) سطر الرسم مابقاش يستخدم panes[step-1] | `2d421ff4` |
| UJ-ORG-5.2 | `uj-org-5-2.named.test.cjs` | `31f6d6d2` | ✗ x UJ-ORG-5.2: حقل النطاق موجود في كيان الموظفين وموسوم إجباري — مفيش حقل scope في كيان الموظفين | `16e5ac31` |
| UJ-ORG-8 | `uj-org-8.test.js` | `59018c0e` | ✗ x UJ-ORG-8: السطر فيه from وto — {"role":"operations","pw":false,"reset_2fa":false} | `4c268ab1` |
| UJ-PARTY-EMAIL | `uj-party-email.test.js` | `a5f4ed48` | ✗ x UJ-PARTY-EMAIL: meta.js: الأطراف فيها حقل email — -1 | `afe45cd9` |
| UJ-PAY-01-3 ⚠️ ⁑ | `uj-pay-01-3.named.test.cjs` | `cf4ad76a` | ✗ x UJ-PAY-01-3: payoutgate.test.js وقع (1) — Error: Cannot find module '../payoutgate' | `82af30ad` |
| UJ-PAY-02 ⚠️ | `uj-pay-02-payment-demands.test.js` | `1ef9d2b6` | ✗ x UJ-PAY-02: تحميل paydemand فشل: Cannot find module '../paydemand' | `9f670af0` |
| UJ-PAY-02-2 | `uj-pay-02-2-predue-reminders.test.js` | `ee5a8b2f` | ✗ x UJ-PAY-02-2: ١) المستند اللي بعد ٥ أيام أخد تذكير واحد — 0 | `1ef9d2b6` |
| UJ-PAY-03-3 ⚠️ | `uj-pay-03-3.named.test.cjs` | `cf4ad76a` | ✗ x UJ-PAY-03-3: payoutgate.test.js وقع (1) — Error: Cannot find module '../payoutgate' | `82af30ad` |
| UJ-PAY-07-3 | `uj-pay-07-3.named.test.cjs` | `6c8bd307` | ✗ x UJ-PAY-07-3: ١) فلتر الطرف — 3 | `ee5a8b2f` |
| UJ-PAY-08 | `uj-pay-08-pay-07-3.test.js` | `6c8bd307` | ✗ x UJ-PAY-08: ١) فلتر الطرف — 3 | `ee5a8b2f` |
| UJ-PERF-DEAD | `uj-perf-dead.test.js` | `d7ede668` | ✗ x UJ-PERF-DEAD: اتشال: browserLang | `20310686` |
| UJ-PLAN ⚠️ | `uj-plan.named.test.cjs` | `3714dc9e` | ✗ x UJ-PLAN: ujplan-00-routes.test.cjs وقع (1) — Error: Cannot find module '/root/.p2wt/3714dc9e/transportplans' | `7f19efee` |
| UJ-PLAN-20 | `uj-plan-20-ensure-alter.test.cjs` | `885671a9` | ✗ x UJ-PLAN-20: uj-plan-20-ensure-alter.test.cjs وقع (1) — Error: no such column: next_date | `963a7a8f` |
| UJ-PLN-11 | `uj-pln-11.test.js` | `a3137556` | ✗ x UJ-PLN-11: الأدمن والتشغيل والمحاسب والمبيعات بيشوفوا المؤشرات — admin | `59018c0e` |
| UJ-POLDELIV-VOCAB | `uj-poldeliv-vocab.named.test.cjs` | `130d9059` | ✗ x UJ-POLDELIV-VOCAB: حقل unload_papers في meta قايمته من poldeliv.VALUES | `a5ba56b0` |
| UJ-PRICE-11 ⚠️ | `uj-price-11.named.test.cjs` | `ce2c06ce` | ✗ x UJ-PRICE-11: uj-price11-agent-wa.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/ce2c06ce/agentwa' | `342a5d95` |
| UJ-PRICE-20 | `uj-price-20-weight-tiers.test.js` | `5cb92cf4` | ✗ x UJ-PRICE-20: ٢) خريطة الكائنات اتحفظت (مش فاضية) | `c82ec920` |
| UJ-PRICE-21 | `uj-price-21-phone-reply.test.js` | `c82ec920` | ✗ x UJ-PRICE-21: ١) «مكالمة» مش خيار في VIA — 'تطبيق المورد', 'مكالمة', 'واتساب', 'أخرى' | `fa88447a` |
| UJ-PROJ-03 | `uj-proj-03-team-email.test.cjs` | `41cd877b` | ✗ x UJ-PROJ-03: النداء بيبعت email :: api('portal/team', { method: 'POST', body: { name: nm.value, perms: read(pr) } }); refresh(); creds(c, | `42029d66` |
| UJ-PUSH-01 | `uj-push-01.named.test.cjs` | `59a27134` | ✗ x UJ-PUSH-01: uj-push-delivery.test.js وقع (1) — Error: no such table: push_retry ¦ SQL: SELECT * FROM push_retry | `a81bb3c1` |
| UJ-QR-LOCAL | `uj-qr-local.test.js` | `34388d30` | ✗ x UJ-QR-LOCAL: public/qr-mini.js موجود | `ea85ca52` |
| UJ-QUOTE-WITHDRAW-NOTIFY ⚠️ | `uj-quote-withdraw-notify.test.js` | `19e454a2` | ✗ x UJ-QUOTE-WITHDRAW-NOTIFY: (أ) السحب نجح — Q.withdraw is not a function | `7108e6a7` |
| UJ-RC-BLOCK ⚠️ | `uj-rc-block.test.js` | `6d71d589` | ✗ x UJ-RC-BLOCK: uj-rc-block.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/6d71d589/pricegate' | `03ff53a9` |
| UJ-RC-PRICE | `uj-rc-price.named.test.cjs` | `03ff53a9` | ✗ x UJ-RC-PRICE: موديول pricevis موجود (مصدر واحد لقاعدة الظهور والمنع) | `ab352720` |
| UJ-REF-TARIFF ⚠️ | `uj-ref-tariff.test.js` | `e8d373eb` | ✗ x UJ-REF-TARIFF: uj-ref-tariff.test.js وقع (1) — Error: Cannot find module '../reftariff' | `5834e8c3` |
| UJ-REF-TARIFF-STORE | `uj-ref-tariff-store.test.cjs` | `5834e8c3` | ✗ x UJ-REF-TARIFF-STORE: أدنى محفوظ = 10,625 — undefined | `9ccef0dc` |
| UJ-REF-TARIFF-UI | `uj-ref-tariff-ui.test.js` | `3ba685ec` | ✗ x UJ-REF-TARIFF-UI: النطاق بمبلغين وبشرطة – وبالعملة — "السعر التقديري:  • 107 كم • تعريفة مرادكو المعتمدةالسعر التقديري: السعر التقديري:  | `c1a5e63a` |
| UJ-ROLES ⚠️ | `uj-roles.named.test.cjs` | `dfd7715c` | ✗ x UJ-ROLES: uj-perms-partner-20261221.test.js وقع (1) — Error: Cannot find module '../idverify' | `f26a74e6` |
| UJ-RP-11 ⚠️ | `uj-rp-11.test.cjs` | `87d18e13` | ✗ x UJ-RP-11: موديول تقرير التسليم موجود — "Cannot find module '../podreport'\nRequire stack:\n- /root/.p2wt/87d18e13/test/uj-rp-11.test.cjs | `8f9177ac` |
| UJ-RP-12 ⚠️ | `uj-rp-12.test.js` | `51a0ffae` | ✗ x UJ-RP-12: uj-rp-12.test.js وقع (1) — Error: Cannot find module '../agentfuel' | `39415c39` |
| UJ-RP-3 | `uj-rp-3.test.js` | `9eaac2f2` | ✗ x UJ-RP-3: المحاسب بيشوف تقرير التحصيل — شرط مش متحقق | `a3137556` |
| UJ-RP-5 ⚠️ ⁑ | `uj-rp-5.named.test.cjs` | `380b1ef3` | ✗ x UJ-RP-5: uj-price-12.test.cjs وقع (1) — TypeError: FU.syncQuotes is not a function | `9de4664e` |
| UJ-SC-06 ⚠️ | `uj-sc-06.test.js` | `f46e9858` | ✗ x UJ-SC-06: uj-sc-06.test.js وقع (1) — Error: Cannot find module '../viewlog' | `044bf354` |
| UJ-SC-08 ⚠️ | `uj-sc-08-lockouts.test.cjs` | `d5d32bd6` | ✗ x UJ-SC-08: uj-sc-08-lockouts.test.cjs وقع (1) — Error: Cannot find module '../lockouts' | `20a07665` |
| UJ-SEED-01 ⚠️ | `uj-seed-01.test.js` | `b2a7c531` | ✗ x UJ-SEED-01: uj-seed-01.test.js وقع (1) — Error: Cannot find module '../scripts/seedops' | `9395f806` |
| UJ-SET-01 | `uj-set-01.test.cjs` | `49ac1c9d` | ✗ x UJ-SET-01: القايمة فاضية — كل الخمسة اتعمل لهم معالج — 6 | `f46e9858` |
| UJ-SHEETKEY | `uj-sheetkey.test.js` | `ea85ca52` | ✗ x UJ-SHEETKEY: sheetKeyPanel موجودة | `b1e68721` |
| UJ-SIGNUP-NID | `uj-signup-nid.named.test.cjs` | `83911977` | ✗ x UJ-SIGNUP-NID: العمود national_id موجود في signups على قاعدة متولّدة من الكود — 30 | `b757e75e` |
| UJ-SOP-10 ⚠️ ⁑ | `uj-sop-10.named.test.cjs` | `03875307` | ✗ x UJ-SOP-10: uj-truck-08.test.cjs وقع (1) — TypeError: MET.assignStamp is not a function | `8ec1fd37` |
| UJ-TAX-CLIENTS ⚠️ | `uj-tax-clients-behavior.test.js` | `4f3016db` | ✗ x UJ-TAX-CLIENTS: uj-tax-clients-behavior.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/4f3016db/public/taxclients-ui.js' | `ab3b9b47` |
| UJ-TRUCK-08 ⚠️ | `uj-truck-08.test.cjs` | `03875307` | ✗ x UJ-TRUCK-08: uj-truck-08.test.cjs وقع (1) — TypeError: MET.assignStamp is not a function | `8ec1fd37` |
| UJ-TRUCK-16 ⚠️ ⁑ | `uj-truck-16.named.test.cjs` | `cf4ad76a` | ✗ x UJ-TRUCK-16: payoutgate.test.js وقع (1) — Error: Cannot find module '../payoutgate' | `82af30ad` |
| UJ-TWOWAY-FINAL | `uj-twoway-final.named.test.cjs` | `597b0f6b` | ✗ x UJ-TWOWAY-FINAL: محاولة تعديل التقييم بترفض 409 — null | `047fe9c8` |
| UJ-TWOWAY-ISO | `uj-twoway-iso.named.test.cjs` | `5896b0cd` | ✗ x UJ-TWOWAY-ISO: عميل ما يقراش نقلة عميل تاني :: 200 | `d5cda337` |
| UJ-UNIT-01 | `uj-unit-01-offer-unit.test.js` | `37c8a6c8` | ✗ x UJ-UNIT-01: ١) «بالوزن (طن)» في خانة الوحدة مايترفضش بـ٤٠٠ :: 400 · {"error":"وحدة الحساب: القيمة (بالوزن (طن)) ليست من القائمة","error_ | `29db071d` |
| UJ-UNIT-CALC | `uj-unit-calc.test.js` | `13cf398b` | ✗ x UJ-UNIT-CALC: دالة unitFromCalc موجودة في app.js | `48b07bcc` |
| UJ-UX-EMPTY-01 | `uj-ux-empty-01.test.js` | `5a91a4ce` | ✗ x UJ-UX-EMPTY-01: facRows بتحمي من factors مش مصفوفة — "const facRows = (fs) => fs.map(x => h('div', {}, h('span', { class: 't' }, x.w ? ' | `8b98e048` |
| UJ-UX-NOTE-01 | `uj-ux-note-01.test.js` | `dfd0a5bd` | ✗ x UJ-UX-NOTE-01: قاعدة .dz-cond-bad في الوضع الغامق موجودة | `fc749678` |
| UJ-UX-SWEEP ⚠️ | `uj-ux-sweep.test.js` | `b0919371` | ✗ x UJ-UX-SWEEP: uj-ux-sweep.test.js وقع (1) — Error: ENOENT: no such file or directory, open '/root/.p2wt/b0919371/public/ux-fixes.css' | `a5f4ed48` |
| UJ-VR-04 | `uj-vr-04.test.js` | `35bf3c22` | ✗ x UJ-VR-04: الشاشتين موجودين في app.js ومتوصّلين — شاشة السواق مش موجودة | `83409d8c` |
| UJ-VR-06 | `uj-vr-06.named.test.cjs` | `f7ea85ab` | ✗ x UJ-VR-06: UJ-VR-06 · سواق بدون رقم قومي مرفوض برسالة واضحة (422) — NID_REQUIRED/400 | `de55d73e` |
| UJ-WEB-7 | `uj-web-7.named.test.cjs` | `34db4884` | ✗ x UJ-WEB-7: UJ-VENDOR-14 · بوابة المورد بتعرض التقييم والتجديدات | `9598fbcd` |
| UJ-XSS-01 | `uj-xss-01-dzsafehtml-behavior.test.js` | `56b04dc6` | ✗ x UJ-XSS-01: dzSafeHtml موجودة في public/app.js | `88837750` |
| VAT-NO-HIDDEN-ANYWHERE | `vat-no-hidden-anywhere.named.test.cjs` | `2d54b391` | ✗ x VAT-NO-HIDDEN-ANYWHERE: (٣) كل قيود الدفتر متوازنة — الضريبة مش مدفونة في الإيراد — [{"ref":"OP-H1","kind":"فاتورة عميل","debit":12768," | `1cf342fe` |
| VAT-PER-BOL-QUESTION ⚠️ | `vat-per-bol-question.test.js` | `fabe3f33` | ✗ x VAT-PER-BOL-QUESTION: vat-per-bol-question.test.js وقع (1) — Error: Cannot find module '/root/.p2wt/fabe3f33/vatswitch' | `2d54b391` |
| VAULTGATE-RAW-TOKEN | `vaultgate-raw-token.test.js` | `6ad625af` | ✗ x VAULTGATE-RAW-TOKEN: صف جلسة الخزنة متخزن هاش :: ["8ba88be1e92e3ee8d2efd2363f097524c57c6229f2738e2759237b4260507c66"] | `d355e61d` |
| VISIBILITY-FAIL-CLOSED ⚠️ | `visibility-fail-closed.test.js` | `37eb0633` | ✗ x VISIBILITY-FAIL-CLOSED: visibility-fail-closed.test.js وقع (1) — TypeError: CR.approvedFilter is not a function | `dc3e1827` |
| WB-04 | `wb-04-chat-call.test.js` | `b4a7b110` | ✗ x WB-04: السواق بدأ مكالمة — المسار غير موجود | `1fec8aec` |
| WB-05 | `wb-05-partner-client-phones.test.js` | `f20bc24d` | ✗ x WB-05: قايمة منح الشركاء مفيهاش «تليفونات العملاء» (client_phones) :: ["profits","salaries","custody","client_phones","bank_accounts","e | `d65e1584` |
| WB-07 | `wb-07-agent-phones.test.js` | `74bfeea2` | ✗ x WB-07: home: مفيش رقم موبايل السواق في الرد :: {"agent":{"code":"AG-001","name":"وكيل الاختبار","phone":"","area":"","track":"","status" | `3d1ffdd9` |
| WEBAUTHN-OPTIONAL | `webauthn-optional.test.js` | `6b9c387b` | ✗ x WEBAUTHN-OPTIONAL: optionaldep بيصدّر tryRequire | `731f546e` |
| WP-13 ⚠️ | `wp-13.named.test.cjs` | `43ce263e` | ✗ x WP-13: roadexp.test.cjs وقع (1) — Error: Cannot find module '../roadexp' | `b0e36178` |
| WP-27 ⚠️ | `wp-27.named.test.cjs` | `612b0a81` | ✗ x WP-27: wp27-fund.test.js وقع (1) — TypeError: P.distributionEntries is not a function | `1f3bbc58` |

## تيست بيفشل على HEAD — محتاج مراجعة

| البند | التيست | سطر الفشل على HEAD |
|---|---|---|
| ARCHIVE-NAME-COLLISION | `test/archive-name-collision.test.cjs` | ✗ x ARCHIVE-NAME-COLLISION: (١) archiveName موجودة وبترجّع اسم |
| AUDIT-NO-CODE | `test/audit-no-code.test.js` | ✗ x AUDIT-NO-CODE: ٢) التسجيل بقى في after(code) —     const _uv = String(input.unit).trim();     if (_allowed. |
| BACKUP-CHECK-FALSE-DELIVERED | `test/backup-check-false-delivered.test.cjs` | ✗ x BACKUP-CHECK-FALSE-DELIVERED: (أ) بصمة غلط = مش DELIVERED — "DELIVERED ¦ name=dz-2026-12-25-0300.dzbk ¦ kid=k1 ¦ age_h=2.0 ¦ file=presen |
| BOL-AND-INSURE-GATES-DENY | `test/gates-bol-insure-deny-1222.test.js` | ✗ x BOL-AND-INSURE-GATES-DENY: غياب المفتاح: تحميل من غير بوليصة = مرفوض — عدّى من غير بوليصة: {"ok":true,"off":true} |
| BOL-OFFER-READ-SILENT | `test/bol-offer-read-silent.test.js` | ✗ x BOL-OFFER-READ-SILENT: فشل القراءة مسجَّل سبب منع واحد صريح في snapshot.missing  ["parties.operator.name","route.distance_km","truck.hea |
| BULK-CTX | `test/createguard-paths.named.test.cjs` | ✗ x BULK-CTX: CREATE-GUARD-PATHS: مناقصة: عميل حده ٥٠٠٠ وطلب ٦٠٠٠ ⇒ مرفوض — null |
| CARGO-FREE-TEXT | `test/cargo-free-text.test.js` | ✗ x CARGO-FREE-TEXT: cargo-free-text.test.js وقع (1) — Error: Cannot find module '../cargotext' |
| CLOSE-GUARD-BOOT | `test/closeguard-boot-and-precheck.test.js` | ✗ x CLOSE-GUARD-BOOT: ١) الـtriggers موجودة على القاعدة بعد تحميل السيرفر :: عدد: 0 |
| COLLECT-FAIL-LOUD | `test/collect-fail-loud-1225.test.js` | ✗ x COLLECT-FAIL-LOUD: ١) فشل قراءة التحصيل بيرمي — مش بيرجّع نقلة «مدفوع صفر» في السكوت — returned undefined rows |
| COMPUTED-OP-404 | `test/computed-op-404-message-1225.test.js` | ✗ x COMPUTED-OP-404: ١) ٤٠٩ — مش ٤٠٤ (كان بيقول النقلة مش موجودة) — 404 |
| CREATE-GUARD-ONE-DOOR | `test/createguard.named.test.cjs` | ✗ x CREATE-GUARD-ONE-DOOR: الفحص وقع — Cannot find module '../createguard' |
| CREATE-GUARD-PATHS | `test/createguard-paths.named.test.cjs` | ✗ x CREATE-GUARD-PATHS: مناقصة: عميل حده ٥٠٠٠ وطلب ٦٠٠٠ ⇒ مرفوض — null |
| CREDIT-LIMIT-NOT-ON-PORTAL-PATH | `test/credit-limit-portal-path.test.js` | ✗ x CREDIT-LIMIT-NOT-ON-PORTAL-PATH: البوابة متنادية على مسار طلب العميل (portal.js) — مش متنادية |
| CUSTODY-ACK-SCREEN | `test/custody-ack-screen.test.js` | ✗ x CUSTODY-ACK-SCREEN: ونفس الإقرار في custodyack (custody_client_ack) — السجلين متطابقين |
| CUSTODYACK-SWALLOWED-AUDIT | `test/custodyack-swallowed-audit.test.js` | ✗ x CUSTODYACK-SWALLOWED-AUDIT: ٣) لو التدقيق وقع، الإقرار مابينجحش بصمت :: null |
| DATA-CARGO-VALUE | `test/data-cargo-value-web-field.test.js` | ✗ x DATA-CARGO-VALUE: خانة قيمة الشحنة في بوابة الويب بعنوانها الجديد |
| DELIVER-GATE | `test/uj-deliver-gate.test.js` | ✗ x DELIVER-GATE: سيناريو ٥: شركة آجل (credit30 من العرض) ومتحصّل صفر → التسليم يعدي |
| DOC-HTTP-EVIDENCE-DEAD | `test/doc-http-evidence-dead.test.js` | ✗ x DOC-HTTP-EVIDENCE-DEAD: ١) الدوال مصدّرة |
| DOCS-GATE-READ | `test/docsgate-read-1222.test.js` | ✗ x DOCS-GATE-READ: - رخصة عربية: مرفق مرفوع وحالته فاضية (مش معتمد) = مرفوضة — الثغرة مقفولة |
| DOCS-GATE-READ-2 | `test/docsgate-read-1222.test.js` | ✗ x DOCS-GATE-READ-2: - رخصة عربية: مرفق مرفوع وحالته فاضية (مش معتمد) = مرفوضة — الثغرة مقفولة |
| DRILL-TEMPLATE | `test/drill-template.test.js` | ✗ x DRILL-TEMPLATE: تعليق شبه جدول مابيكسرش العدّ (rc=0) — {"rc":3,"names":3,"tables":1,"stdout":"TPL_NAMES=3 TPL_TABLES=1\n"} |
| DRIVER-CUSTODY-ACK-MISSING | `test/custody-ack-screen.test.js` | ✗ x DRIVER-CUSTODY-ACK-MISSING: CUSTODY-ACK-SCREEN: ونفس الإقرار في custodyack (custody_client_ack) — السجلين متطابقين |
| DRIVER-ROUTER-SWALLOWS-NAMESPACE | `test/driver-router-fallthrough.test.cjs` | ✗ x DRIVER-ROUTER-SWALLOWS-NAMESPACE: DRIVER-ROUTER: المسار بيوصل للراوتر اللي بعد driver.js (مش 404 من driver.js)  — 404 غير موجود |
| DWELL-LINE-UNAVAILABLE | `test/dwell-line-unavailable.test.js` | ✗ x DWELL-LINE-UNAVAILABLE: فشل حساب العطلة مارجّعش فاتورة ناقصة في السكوت  [{"description":"نولون النقل","qty":1,"unit":"نقلة","unit_price" |
| EASYCASH-FEE | `test/easykash-fee-setting.test.js` | ✗ x EASYCASH-FEE: easykash-fee-setting.test.js وقع (1) — TypeError: PL.feePct is not a function |
| EASYCASH-FEE-NOT-ON-CLIENT | `test/easycash-fee-not-on-client.test.js` | ✗ x EASYCASH-FEE-NOT-ON-CLIENT: الفرق الكبير مش بيرمي AMOUNT_MISMATCH :: المبلغ في الـ callback 1100 غير مطابق للمستحق 1000 |
| FM-41 | `test/agent-targets-203.test.cjs` | ✗ x FM-41: agent-targets-203.test.cjs وقع (1) — TypeError: A.thisPeriod is not a function |
| GATES-DENY-DEFAULT | `test/gates-deny-default-1222.test.js` | ✗ x GATES-DENY-DEFAULT: norm: true = منع — WG.norm is not a function |
| GL-AUDIT-1225 | `test/gl-audit-trail-1225.test.js` | ✗ x GL-AUDIT-1225: ١) صف تدقيق واحد بعد الإنشاء — 0 |
| GL-FOUR-EYES-1225 | `test/gl-four-eyes-null-maker-1225.test.js` | ✗ x GL-FOUR-EYES-1225: ٢) اعتماد قيد بلا منشئ -> 403 (كان 200 على الأب) — 200 {"id":2,"no":"JE-00002","entry_date":"2026-12-25","memo":"قيد  |
| GUARDS-CREDIT-OFFERS | `test/credit-block-offers.test.js` | ✗ x GUARDS-CREDIT-OFFERS: ٢) الرفض اتسجل في التدقيق :: مفيش صف audit |
| JOURNAL-INVOICE-SILENT | `test/silent-catch-money-1225.test.js` | ✗ x JOURNAL-INVOICE-SILENT: ١) فشل قراءة الفواتير الصادرة بيرمي — مش _invOf فاضية في السكوت — returned 0 entries |
| MONEY-CATCHES-1223 | `test/money-catches-1223.test.js` | ✗ x MONEY-CATCHES-1223: ١) مفيش catch فاضي في opCollected (كان بيفضي خريطة المحصّل) |
| NOTEST-FAIL-CLOSED | `test/collect-fail-loud-1225.test.js` | ✗ x NOTEST-FAIL-CLOSED: ١) فشل قراءة التحصيل بيرمي — مش بيرجّع نقلة «مدفوع صفر» في السكوت — returned undefined rows |
| PAYMENT-GATES-13-OF-15-WARN | `test/payment-gates-all-block.test.js` | ✗ x PAYMENT-GATES-13-OF-15-WARN: PAYMENT-GATES: عدد البوابات ١٥ — 17 |
| PAYTRANSFER-EXPIRE-SILENT | `test/silent-catch-money-1225.test.js` | ✗ x PAYTRANSFER-EXPIRE-SILENT: ١) فشل قراءة الفواتير الصادرة بيرمي — مش _invOf فاضية في السكوت — returned 0 entries |
| PRICE-APPROVAL-ON-AGREEMENT | `test/price-approval-on-agreement.named.test.cjs` | ✗ x PRICE-APPROVAL-ON-AGREEMENT: «تم الاتفاق» من غير اعتماد ⇒ مرفوض — 200 {"ok":true,"changed":["status"]} |
| SEED-DATA-NOT-FLAGGED-TEST | `test/health-orphans-ignores-disabled.test.js` | ✗ x SEED-DATA-NOT-FLAGGED-TEST: SEED-DATA · حساب معطّل بلا طرف مش بيخلّي الحالة degraded :: ["C-GONE-OFF","C-GONE-ON"] |
| TARIFF-RANGE-NOT-PERSISTED | `test/tariff-range-persisted.test.js` | ✗ x TARIFF-RANGE-NOT-PERSISTED: TARIFF-RANGE: النطاق الأدنى −١٥٪ = ١٧٠٠٠ (كان مش موجود خالص) — متوقع 17000 · طلع undefined |
| TAX-SCREEN-VS-INVOICES-API-MISMATCH | `test/tax-screen-vs-invoices.test.js` | ✗ x TAX-SCREEN-VS-INVOICES-API-MISMATCH: TAX-SCREEN: عمود الشاشة اسمه «عدد الحركات الضريبية» مش «عدد الفواتير» |
| UA-BLOCK-LOGIN | `test/ua-block-login.test.js` | ✗ x UA-BLOCK-LOGIN: (١) UA diziel-ai-staff/1 => 403 — status 401 body={"error":"اسم المستخدم أو كلمة المرور غير صحيحة","error_en":"Wrong use |
| UI-009 | `test/ui-009.test.js` | ✗ x UI-009: قبل الإلغاء فيه askConfirm |
| UI-231 | `test/ui-231.test.js` | ✗ x UI-231: «الصفحة غير موجودة» موجودة |
| UI-264 | `test/ui-264.test.js` | ✗ x UI-264: مفيش err.textContent = e.message غير محمي — باقي: 3 |
| UJ-AGENT-12 | `test/uj-shipment-source.test.js` | ✗ x UJ-AGENT-12: UJ-ORDER-20 النقلة في شاشة العمليات بتورّث مصدر الطلب وشروطه — شروط الطلب مش واصلة للنقلة: {"pay_terms":null,"pay_method":n |
| UJ-AQC-7 | `test/uj-aqc-7-client-retention.test.js` | ✗ x UJ-AQC-7: القيمة الافتراضية ٩٠ من الإعدادات مش من الكود — {} |
| UJ-CLIENT-08 | `test/uj-hide-commission.test.js` | ✗ x UJ-CLIENT-08: النولون لسه ظاهر للعميل |
| UJ-CLIENT-10 | `test/track-client-hidden-fields.test.js` | ✗ x UJ-CLIENT-10: TRACK-CLIENT-HIDDEN-FIELDS: حمولة العميل بترجع — null |
| UJ-DISP-03 | `test/uj-disp-03-agent-report.test.js` | ✗ x UJ-DISP-03: الوكيل بيرفع بلاغ من تطبيقه :: 404 {"error":"غير موجود","error_en":"Not found"} |
| UJ-DRIVER-08 | `test/uj-driver-08.test.js` | ✗ x UJ-DRIVER-08: /supplier/ زي ما هو (مالوش علاقة بالبند) |
| UJ-L10N-TEXT | `test/uj-l10n-text-match.test.js` | ✗ x UJ-L10N-TEXT: نص التعليق بيتعرض خام (dzRaw) |
| UJ-MGR-1 | `test/uj-mgr-1.test.js` | ✗ x UJ-MGR-1: شاشة المدير مربوطة في قايمة الداشبورد للمدير بس — لينك الشاشة مش متوصل بالصفحة |
| UJ-OFF-2.2 | `test/uj-off-2-2-company-doc-fields.test.js` | ✗ x UJ-OFF-2.2: ورقة من غير بيانات → مرفوضة — 200 {"ok":true,"doc":{"id":1,"title":"موافقة الوزارة","number":"","category":"","issue":null," |
| UJ-ORDER-20 | `test/uj-shipment-source.test.js` | ✗ x UJ-ORDER-20: UJ-ORDER-20 النقلة في شاشة العمليات بتورّث مصدر الطلب وشروطه — شروط الطلب مش واصلة للنقلة: {"pay_terms":null,"pay_method":n |
| UJ-OWNER-14 | `test/uj-shipment-source.test.js` | ✗ x UJ-OWNER-14: UJ-ORDER-20 النقلة في شاشة العمليات بتورّث مصدر الطلب وشروطه — شروط الطلب مش واصلة للنقلة: {"pay_terms":null,"pay_method":n |
| UJ-PAY-08-1 | `test/uj-pay-08-1-claim-invoice-link.test.js` | ✗ x UJ-PAY-08-1: uj-pay-08-1-claim-invoice-link.test.js وقع (1) — Error: NOT NULL constraint failed: invoices.created_at |
| UJ-PRICE-17 | `test/uj-price-17-confirm-price.test.js` | ✗ x UJ-PRICE-17: تأكيد السعر المرسل بيعدي :: 400 {"error":"تعديل مبلغ بعد الإصدار أو التحصيل محتاج سبب مكتوب — ابعت الهيدر X-Edit-Reason."," |
| UJ-SEC-PARTYROLES | `test/partyroles.test.cjs` | ✗ x UJ-SEC-PARTYROLES: المالك: أسطول وطلب نقل بدون موافقة عربية — {"driver_phone":true,"map":true,"request":true,"approve_truck":false,"flee |
| UJ-SET-02-1 | `test/uj-set-02-settings-atomic.test.js` | ✗ x UJ-SET-02-1: كل مفتاح محمي موجود في الفحوص المسبقة — dwell_fee_invoice |
| UJ-SOC-3 | `test/ujmisc-soc3-job.test.js` | ✗ x UJ-SOC-3: socialTick مصدَّر |
| UJ-TRUCK-09 | `test/uj-truck-09-10-accept.test.js` | ✗ x UJ-TRUCK-09: UJ-TRUCK-10: وعربية الشركة بتبدأ على طول :: لازم تقبل الرحلة الأول من شاشة «رحلاتي» قبل ما تسجّل أي مرحلة. |
| UJ-TRUCK-10 | `test/uj-truck-09-10-accept.test.js` | ✗ x UJ-TRUCK-10: وعربية الشركة بتبدأ على طول :: لازم تقبل الرحلة الأول من شاشة «رحلاتي» قبل ما تسجّل أي مرحلة. |
| WB-03-06 | `test/wb-03-06-tel-links-exist.test.js` | ✗ x WB-03-06: ٣) زر «اتصال» بتاع الشركة موجود |

## ليه تيست بس مطلعش منه دليل

`APPROVAL-DEFAULT` · `ASSIGNGATE-FAIL-CLOSED` · `CANCEL-WINDOW` · `CLIENT-DOCS-GATE` · `COLLECT-UNAVAILABLE` · `COMMISSION-BASE` · `DWELL-FEE-APPROVAL` · `EMPTY-INVOICE` · `GATE-QUERY-FAIL` · `GATES-FAIL-CLOSED` · `INSURANCE-OWNER` · `LATE-PENALTY-SETTINGS` · `LOAD-PAY-GATE-SWITCH` · `MOVE-GATE` · `PAPER-BOL-FEE` · `PAY-GATE-FAIL-CLOSED` · `PERMS-5-FAILCLOSED` · `PH-02-F02` · `PH-02-F09` · `PRICE-RESIDUAL` · `PROD-TERMS-NO-ADDRESS` · `PROD-XSS-LIVE` · `PROJECTS-SCREEN-STUCK-LOADING` · `PUBLIC-LINK-404-W-TOKEN-PORTAL` · `RATES-3-5-2` · `RATES-3-5-2-DISPLAY` · `RATES-3-5-2-TAX` · `REFTARIFF-SPREAD-SETTING` · `RELEASE-RED-1222` · `SCHEMA-GAPS-1223` · `SCHEMA-OBJECTS-1223` · `SEC-2FA-RECOVERY` · `SITE-567-DOMAIN` · `TEST-FILTER-ALL` · `TRIP-09` · `TRUCK-04` · `UI-004` · `UI-024` · `UJ-ACC-05` · `UJ-AGING-INSTALL` · `UJ-AI-4` · `UJ-BG-01` · `UJ-BID-01` · `UJ-BOL-BROKER-01` · `UJ-CHAT-ONE` · `UJ-CLIENT-05` · `UJ-CLIENT-13` · `UJ-CLOSE-05-2` · `UJ-CUSTODY-GATE` · `UJ-DEP-26` · `UJ-DEP-28` · `UJ-DISP-11-12` · `UJ-FORM-01` · `UJ-HAZ-01` · `UJ-HAZ-02` · `UJ-INSTALL` · `UJ-INSTALL-LEDGER` · `UJ-LEGAL-273-01` · `UJ-LEGAL-ADDR-01` · `UJ-LEGAL-AUTOCHECK` · `UJ-LOAD-GATE-WIRE` · `UJ-MONEY-BUMP-1` · `UJ-NOTIF-DEEP-SWEEP` · `UJ-ORDER-04` · `UJ-PORTAL-FIELDS-01` · `UJ-PORTAL-FIELDS-02` · `UJ-PRICE-COMM-1` · `UJ-PRV-10` · `UJ-PRV-5` · `UJ-PRV-9` · `UJ-TAX-01` · `UJ-TAX-01-1` · `UJ-TRUCK-01` · `UJ-TRUCK-04` · `UJ-TWOWAY` · `UJ-TX-07` · `UJ-VR-11` · `WB-06` · `WEIGH-CANCELED-FILTER`

## مفيش تيست

`BLOCKGATE-1223` · `CREDIT-COMMITMENT-ALL-OPS` · `DEC-051` · `DEF-04` · `DEF-06` · `DEF-07` · `DEF-12` · `DELIVERED-STALE` · `DZL-2026-000010` · `FM-30` · `FND-04-1` · `GATE-UNBLOCK` · `GUARDS-CREDIT-REVERT` · `GUARDS-ZERO` · `IT-06` · `IT-07` · `KA-DISCOUNT-DEAD-CALL` · `LEGAL-567` · `MONEY-READ-APPROVAL` · `NO-LIABILITY-CAP` · `NOTIF-TYPE` · `PARTNER-STATEMENT-ACCOUNTING` · `PH-04` · `PH-07-F13` · `PL-575` · `PROVIDER-STATEMENT-ACCOUNTING` · `RATES-3-5-2-ROLLOUT` · `REQ-1161` · `SEC-LOGINGATE` · `SQL-LINT` · `SQL-SCAN` · `TERMS-V3` · `TERMS-V3-LIVE` · `TRIP-RATES-UI` · `UJ-DEP-17` · `UJ-DOCS-DEADCODE` · `UJ-LEGAL-PATCH-DZCOM` · `UJ-LEGAL-TRACK-90` · `UJ-NOTIF-01` · `UJ-ORDER-36-A` · `UJ-ORG-8-1` · `UJ-PERF-01` · `UJ-PLAN-1` · `UJ-PORTAL-35` · `UJ-SET-02` · `UJ-SET-02-2` · `UJ-SET-02-3` · `UJ-TRACK-PUB` · `WB-03-1`
