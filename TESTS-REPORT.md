# TESTS-REPORT — تيستات باسم البنود (فرع claude/named-tests-1225)

متفرّع من `release-merge-1225` @ `df144659`. ملفات تيست وتقرير بس، مفيش أي تعديل في كود المنتج، ومفيش أي لمس لبرود أو سيرفر.

## الخلاصة

- موانع الإطلاق في تبويب «تيستات مطلوبة»: **86**. اتكتب لها تيست: **48**. **لسه من غير تيست: 38** (القايمة في الآخر).
- فوقهم بندين مطلوبين بالاسم: `UJ-ACC-08` و`UJ-MT-02`.
- ملفات التيست: **50**. منها **48** يفشل على الأب ويعدّي على كوميت الإصلاح، وواحد **محتاج بناء**، وواحد **شرط الأب فيه مايتحققش** (`UJ-ACC-08-FIN-CLOSE-NO-GATE`).
- شرط الشيت «ينجح على `1f53202d`»: **13 تيست بيفشلوا على `1f53202d`** (غير بند «محتاج بناء»)، يعني إصلاحهم موجود في الفرع ومش في الكوميت ده. متعلّمين تحت بـ ❌.

## محتاج بناء

### COLLECT-BLOCKREASON-MISSING
- التيست: `test/collect-blockreason-missing.named.test.cjs` (أحمر على HEAD وعلى `1f53202d` وعلى `bdb17cca`).
- سطر الفشل: `✗ x COLLECT-BLOCKREASON-MISSING: حفظ طلب لعميل متأخر بيترفض «موقوف عن الطلبات الجديدة» — 200 {"ok":true,"changed":["cargo","currency"]}`
- السبب: في `server.js` بلوك `if (e === 'offers' && full.client)` متعشّش **جوه** `if (e === 'ledger')`، فعمره ما بيتنفذ للعروض. `collect.blockReason` نفسها بترجّع `blocked: true` لنفس العميل.

### CREDIT-GATE-IS-DOC-NOT-GATE (جزء التعديل)
- التيست الموجود بيغطي إنشاء الطلب وبيعدّي. تعديل سعر طلب موجود مابيمرش على البوابة (`creditGate` بترجع لما `client` مش ضمن الحقول المتغيّرة). مفيش تيست أحمر للجزء ده.

## شرط الأب مايتحققش

### UJ-ACC-08-FIN-CLOSE-NO-GATE
- التيست: `test/uj-acc-08-fin-close-no-gate.named.test.cjs` (على السيرفر الحقيقي، بوابة الدور على `/api/periodlock`).
- الإصلاح `f18b6d55` ← نجح: 4 ✓ / 0 ✗ · HEAD: نجح · `1f53202d`: نجح
- الأب `7cae7030` ← فشل: `✗ x UJ-ACC-08-FIN-CLOSE-NO-GATE: الفحص وقع — Cannot find module './envload'` — **ده ملف ناقص مش سلوك، فمش دليل**.
- السبب: `f18b6d55` snapshot بيسجّل ملفات كانت على السيرفر من غير كوميت. `server.js` في الأب بينادي `./caproom` (اللي بيوصّل `periodlock`) والملفين مش متكومتين، ومعاهم ملفات تانية كتير. مفيش في التاريخ نسخة شغالة فيها القفل من غير البوابة.
- التيست القديم `uj-acc-08-fin-close-no-gate.test.cjs` عندي بيفشل على `7cae7030` برضه (`Cannot find module '../periodlock'`)، مش بيعدّي عليه.
- على `f18b6d55` قفل الإدارة نفسه كان بيرجع ٥٠٠ (`no such table: period_locks`) ولسه كده على `5310f239`، وشغال على `a0360a4f` وHEAD. عشان كده التيست بيفحص البوابة بس.
- لو محتاجين دليل سلوك قبل/بعد لبند قفل النقلة ماليًا (مش الشهر)، موجود في `UJ-ACC-08` (`4982e9ca`).

## انتبه قبل الدمج

- `test/run-all.js` بيلم أي `*.test.cjs`، فالملفات دي هتدخل في التشغيل الكامل، و`collect-blockreason-missing` هيخليه أحمر لحد ما البند يتبني.
- `run-all.js` نفسه ماشتغلش هنا (بيحاول يكتب قفل في مسار السيرفر `/home/u203575446/...`)، فكل تيست اتشغّل لوحده بـ`node`.
- `npm ci` بيقع لأن `package-lock.json` مش متزامن مع `package.json`، فالمكتبات اتنصبت برّه الريبو.

## طريقة التحقق

لكل زوج: worktree منفصل على أب الإصلاح وعلى كوميت الإصلاح، وبيتنسخ فيه ملف التيست والملفات المساعدة (`test/_named.js`، `_evharness.js`، `_ujops.js`، `_marks.js`، `_planapi.js`). «الأب» = `fix^1`.

## البنود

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

### WB-03-06-TEL-LINKS-EXIST
- التيست: `test/wb-03-06-tel-links-exist.named.test.cjs`
- الأب `fabe3f33` ← فشل: `✗ x WB-03-06-TEL-LINKS-EXIST: public/app.js مافيهوش بناء/استخدام روابط tel: — سطور=4309,14865`
- الإصلاح `c8ed6450` ← نجح: 1 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل
- ملاحظة: فحص على مصدر `public/app.js` (مفيش متصفح). تعريف `telHref` لسه موجود على HEAD بس محدش بيستخدمه.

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

### FX-CENTER-VIEWS-MISSING
- التيست: `test/fx-center-views-missing.named.test.cjs`
- الأب `4edb4502` ← فشل: `✗ x FX-CENTER-VIEWS-MISSING: العرض v_ledger_unified اتعمل عند الإقلاع — no such table: v_ledger_unified`
- الإصلاح `d476191e` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ✅ نجح

### GATES-KEYED-ON-FREE-TEXT
- التيست: `test/gates-keyed-on-free-text.named.test.cjs`
- الأب `3c863b68` ← فشل: `✗ x GATES-KEYED-ON-FREE-TEXT: نقلة حالتها «ملغي» بترفضها بوابة التسليم كملغاة — {"ok":false,"why":"BALANCE_OPEN","due":100,"collected":0,"missing":100,"cur":"جنيه","terms":null,"message":"البضاعة ماتت`
- الإصلاح `73bf51e0` ← نجح: 3 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

### ISTEST-FLAG-UNRELIABLE
- التيست: `test/istest-flag-unreliable.named.test.cjs`
- الأب `ca8337c7` ← فشل: `✗ x ISTEST-FLAG-UNRELIABLE: حساب حقيقي (is_test=0) دخل قبل كده مايتقفلش باسمه — 401 {"error":"اسم المستخدم أو كلمة المرور غير صحيحة","error_en":"Wrong username or password"}`
- الإصلاح `d57bfc00` ← نجح: 2 ✓ / 0 ✗
- على `1f53202d`: ❌ فشل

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

## موانع لسه من غير تيست (38)

دي **ماتفحصتش**، فمش معناها شغالة ولا بايظة. العلامة «؟» يعني كوميت مرشّح من رسالة الكوميت ولسه ماتأكدتش منه.

| البند | كوميت مرشّح |
|---|---|
| CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION | ماحددتش |
| CUSTODY-FLOW-BLOCKS-TRIP | ماحددتش |
| DRIVER-LINK-GOES-TO-DOWNLOAD | ماحددتش |
| EMPTY-INVOICE-NO-LEDGER | 12b8ad69؟ |
| HARDCODED-IS-TEST-FILTER-IN-9-PLACES | ماحددتش |
| PERM-BY-ROLE-FULL | ماحددتش |
| UJ-MONEY-01 | a3fff951؟ |
| UJ-MONEY-02 | ماحددتش |
| UJ-PRICE-10 | ماحددتش |
| UJ-ROLES-ALLOWS | ماحددتش |
| uj-silent-catch-money | ماحددتش |
| APP-CARGO-VALUE-FIELD | ماحددتش |
| BACKUP-NOT-OFF-SERVER | 8c29c52a |
| BANK-ACCOUNT-ADD-FORM-MISSING | ماحددتش |
| CLIENT-DOCS-GATE-PARTIAL | ماحددتش |
| DOC-TEMPLATE-ENGINE | ماحددتش |
| DRILL-TEMPLATE-CACHE-MAKES-RUNS-NON-REPRODUCIBLE | 21895fdc؟ |
| DWELL-ACK-CLOSED-BY-CODE-COMMENT | ماحددتش |
| FEATURES-NOT-MOUNTED-ON-PROD | ماحددتش |
| GATE-PASSED-ENV-OPENS-DEPLOY | f4dabd2a (ضاف تيست بس) |
| HARNESS-ENGLISH-OK-MARKERS | a072f76e (سكربتات bash) |
| I18N-VISIBLE-STRINGS-4065 | ماحددتش |
| I18N-VISIBLE-STRINGS-513 | ماحددتش |
| INFRA-ENFORCE-CONFLICT | 36902699 |
| INTEG-HEAD-MOVES-DIRECT | ماحددتش |
| JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT | ماحددتش |
| MERGE-DROPPED-CODE | ماحددتش |
| PAYGATE-GUARD-FAILS-OPEN | ماحددتش |
| PAYOUTGATE-OPENS-ON-FAILURE | ماحددتش |
| PROD-BRANCH-UNDOCUMENTED | ماحددتش |
| PROD-NOT-DEPLOYED-FROM-RELEASE | ماحددتش |
| REAL-FLEET-CANNOT-PASS-DOC-GATE | ماحددتش |
| SETTLE-GATE-POD-AND-OWNERLOCK | ماحددتش |
| SUPPLIER-QUOTE-UNUSED | ماحددتش |
| UJ-DB-TRIG-01 | ماحددتش |
| UJ-MAINT-01 | ab53a38b؟ |
| UJ-RF-3 | 3c0cf5a7 |
| uj-ct07 | e3efd707 / 5765e2f9 / cfb48d8c؟ |
