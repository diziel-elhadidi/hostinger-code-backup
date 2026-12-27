# دفعة plans-1 — تيست سلوكي لبنود خطط النقل

الفرع: `batch-plans-1` · رأس القياس: `6466f44b3505e01e5659572d5316cfa2eadb6639` (نفس sha اللايف على برود: `dashboard.diziel.app/api/version` رجّع نفس الرقم ٢٧ ديسمبر ٧:٥٦ ص).
الأمر في كل صف واحد: `cd /workspace/repo && DZ_ENVGUARD_CI=1 node test/<الملف>`.

| البند | الكوميت | الأب | ملف التيست | sha256 | على الأب `3714dc9e` | على رأس main `6466f44b` |
|---|---|---|---|---|---|---|
| UJ-PLAN-8 — تنبيه قبل موعد الخطة المتكررة | `7f19efee` | `3714dc9e` | `test/uj-plan-8.alert-before-due.test.cjs` | `40c75e0671e35d4d31ced288af9756444e47b7bd7048a1069eba916560400e1b` | ✗ `404 {"error":"غير موجود"}` على `POST /api/portal/plans` — الموديول مش موجود | ✓ `COUNTER ok=8 bad=0` |
| UJ-PLAN-10 — قوالب لكل نوع بضاعة | `7f19efee` | `3714dc9e` | `test/uj-plan-10.cargo-templates.test.cjs` | `0803a875e43ed71dea13cc78ef7e57fb59b4ef245268e248dbb9087e4a716a91` | ✗ `COUNTER ok=1 bad=5` — الراوت بيرجّع ٠ قوالب | ✓ `COUNTER ok=8 bad=0` |
| UJ-PLAN-12 — الخطة المستخدمة تتقفل ولا تتمسح | `7f19efee` | `3714dc9e` | `test/uj-plan-12.used-plan-locked.test.cjs` | `0e39b5e66597937c19385c3c1b1db927a74d316df778b459944db05af83339a1` | ✗ `404` على إنشاء الخطة | ✓ `COUNTER ok=10 bad=0` |
| UJ-PLAN-13 — حذف خطة غير مستخدمة | `7f19efee` | `3714dc9e` | `test/uj-plan-13.delete-unused-plan.test.cjs` | `06d8c3105e0e24da3615cd3526a8e702af7cd66084cf17a0218ceced93043c2f` | ✗ `404` على إنشاء الخطة | ✓ `COUNTER ok=8 bad=0` |

## اللي كل تيست بيثبته

**UJ-PLAN-8** — خطة متكررة موعدها بعد ٣ أيام: `reminders('2026-12-27')` بيرجّع سطر واحد `days_left=3`؛ التنبيه ظاهر من راوت `GET /api/portal/plans/alerts`؛ خطة موعدها بعد ١٤ يوم مش داخلة؛ خطة مش متكررة مش داخلة؛ بعد `POST /alerts-seen` الراوت بيرجّع صفر. ربط الليلي: `nightly.js:366` بينادي `TP.reminders` + `TP.generateDue` وبيبعت `notify` للطرف.

**UJ-PLAN-10** — `GET /api/portal/plans` بيرجّع ٥ قوالب، كل قالب له `cargo_type` + `fields.truck_type`؛ مبردة ومجمد → «تريلا مبردة»؛ حاويات → «تريلا حاويات»؛ إنشاء خطة من قالب بيمرّر `template_id` ونوع العربية بيتحفظ على الخطة؛ نوع بضاعة مش مزروع مفيش له قالب.

**UJ-PLAN-12** — بعد `POST /:id/order` (٢٠٠): الخطة `locked=true` وحالتها «مستخدمة»، الراوت بيرجّع `can_edit=false` و`can_delete=false`، `PUT` و`DELETE` بيرجّعوا ٤٠٩، الخطة ما اتغيرتش، `transport_plan_uses` فيه سطر بالطلب، وراوت الخطة بيرجّع `uses=1` و`last_offer` = رقم الطلب، والنسخ من الخطة المقفولة بيفتح نسخة مفتوحة.

**UJ-PLAN-13** — مسح خطة غير مستخدمة: ٢٠٠، بعدها `GET /:id` = ٤٠٤، ومش في القائمة؛ خطة مستخدمة: `DELETE` = ٤٠٩ والخطة لسه موجودة.

## ملاحظات قياس

1. **الأب `3714dc9e`** = `7f19efee^` (٢٠ ديسمبر، قبل موديول خطط النقل): `transportplans.js` مش موجود في الشجرة، والراوت بيرد ٤٠٤.
2. **على `7f19efee` نفسه** (كوميت الموديول): التيستات بترجّع ٥٠٠ (`Internal error`) — هارنس ٢٥ ديسمبر مش متوافق مع كود ٢٠ ديسمبر. القياس على الرأس `6466f44b` هو اللي سليم، وهو نفس sha برود.
3. **تيستات قديمة بتفشل غلط:** `test/uj-plan-12.named.test.cjs` و`test/uj-plan-13.named.test.cjs` بيفشلوا على الرأس لأنهم بينشئوا طرف من غير `credit_limit`، فالطلب بيترفض ٤٠٩ من بوابة الائتمان (`createguard` → `credit-gate`)، فالخطة ما بتتقفلش أصلًا والاختبار بيفشل. العيب في تهيئة التيست مش في التطبيق. التيستات الجديدة بتحدد `credit_limit` للطرف قبل الطلب.
4. في الهارنس `db.insert('offers', …)` بيرجّع كود طلب وبيتسجل في `audit`، لكن صف `offers` بيفضل صفر صفوف. أثر الخطة على الطلب متقاس من `transport_plan_uses` ومن `uses/last_offer` في راوت الخطة، مش من جدول `offers`. الحالة دي مش مقيسة على برود.
