# batch-money-01 — وكيل تيست الفلوس (٢٧ ديسمبر ٢٠٢٦)

فرع الدفعة: `batch-money-01` · القاعدة: `6466f44b3505e01e5659572d5316cfa2eadb6639` (prod-live-20261217)

كل تيست ملف جديد باسم البند، بيكلم الراوت/الـAPI الحقيقي (مفيش `require` للموديول اللي بيتقاس،
ومفيش فحص نص ولا وجود ملف). الأمر واحد للاتنين (الأب والإصلاح) — الملف نفسه، بس شجرة الكود بتختلف.

```
DZ_ENVGUARD_CI=1 node test/<ملف التيست>
```

| البند | كوميت الإصلاح | الأب | ملف التيست | sha256 | النتيجة على الأب | النتيجة على الإصلاح | على 6466f44b |
|---|---|---|---|---|---|---|---|
| EMPTY-INVOICE-NO-LEDGER | `1ac37152fba96358f1dafb3d09d2edfc25bd313a` | `7bea46e68f3afb0a3ed71d74b9bb2c4d92160ce7` | `test/empty-invoice-no-ledger.money.behavior.test.js` | `f61074a6b8447e2db84a8ccef4430a9b7130a20679257b2173b83ce680e1dd06` | 4✓ / 3✗ · exit 1 | 7✓ / 0✗ · exit 0 | 7✓ / 0✗ (الإصلاح على الرأس) |
| UJ-DEP-26-MOVE-WIRING | `bee060bcfdb3c714ee8a4a6886a03765d0204df1` | `38aa8bb0d296826d62e750e859d0f607aa63005e` | `test/uj-dep-26-move-wiring.money.behavior.test.js` | `e4d90fce759d39aa3842f819ffa27456f6d2c0753840785669c7e9df1cd7ea32` | 1✓ / 4✗ · exit 1 | 5✓ / 0✗ · exit 0 | 1✓ / 4✗ (الإصلاح مش على الرأس) |
| MISSING-TABLES-SWALLOW-WRITES | `9f6ca56377c1a37a3a0b001aebfcef00f56b1a50` | `4ee06617dc861afcdf7a80c6b110a53c326a0464` | `test/missing-tables-swallow-writes.money.behavior.test.js` | `c993d9e4d1fcae8aa1e5b8e999d42dec47ba9484605729a9468ed4a1032553f6` | 0✓ / 5✗ · exit 1 | 5✓ / 0✗ · exit 0 | 5✓ / 0✗ (الإصلاح على الرأس) |
| UNSET-APPROVAL-DEFAULTS-TO-APPROVED | `022fb4b5da1b12ff5d6fccd3b70f2cc0bbe15760` | `2d92a8a5e9ede249d09b238543ef1178a74b838e` | `test/unset-approval-defaults-to-approved.money.behavior.test.js` | `172fd2b1a398f502b9d7f8a8520b915e173e581ec028339acd527b7316957217` | 3✓ / 2✗ · exit 1 | 5✓ / 0✗ · exit 0 | 3✓ / 2✗ (الإصلاح مش على الرأس) |

## اللي كل تيست بيثبته

**EMPTY-INVOICE-NO-LEDGER** — `POST /api/invoices/from-op` بجلسة أدمن:
نقلة سعرها «بانتظار الموافقة» ⇒ على الأب ٢٠٠ وفاتورة `INV-2026-000001` اتكتبت (المستحق غير المعتمد دخل)،
وعلى الإصلاح ٤٠٠ برسالة «سعر النقلة لسه بانتظار الموافقة الإدارية» ومفيش صف.
الضابط: نقلة معتمدة بتصدر ٢٠٠ برقم فاتورة، ونقلة بمكوّنات صفر بترفض ٤٠٠ — على الاتنين.

**UJ-DEP-26-MOVE-WIRING** — `POST /api/driver/stage` بجلسة سواق، بوابة التحميل `load_pay_gate_mode=block`:
على الأب السواق سجّل «تم التحميل» (٨) من غير أي تحصيل ⇒ ٢٠٠ والحدث اتسجل.
على الإصلاح ⇒ ٤٠٠ «مفيش تحميل قبل الدفع: مستحق مرحلة الوصول …» والمرحلة مش مسجلة.
الضابط: بعد قيد تحصيل معتمد يغطي المستحق ⇒ ٢٠٠ والمرحلة بتسجل.

**MISSING-TABLES-SWALLOW-WRITES** — قاعدة «قديمة» حقيقية (المخطط الكامل بعدين `content_items` و`campaigns` اتشالوا)،
وبعدها إقلاع الإنتاج الحقيقي (`db.js` بـ`schema:false`) والسيرفر:
على الأب `POST /api/growth/content` و`GET /api/growth/content` الاتنين ٥٠٠ (الجدول مش موجود).
على الإصلاح ٢٠٠ والعنصر بيظهر في القايمة بعد الإنشاء (الكتابة اتحفظت).

**UNSET-APPROVAL-DEFAULTS-TO-APPROVED** — `POST /api/portal/contracts/<id>/order` بجلسة عميل:
على الأب الطلب بيتعمل ٢٠٠ بس `approval` فاضي ⇒ `approvalstate.dueOf` = true (مستحق بلا موافقة).
على الإصلاح `approval` = «بانتظار الموافقة» ⇒ `dueOf` = false.

## بنود في الدفعة دي **مش متقاسة** (وسببها بالحرف)

| البند | السبب |
|---|---|
| BANK-ACCOUNT-ADD-FORM-MISSING | الإصلاح `f85468b2` في `public/app.js` (نموذج الشاشة) بس. `POST /api/bank/accounts` موجود وشغال قبل وبعد بنفس السلوك — مفيش فرق على الراوت يفرّق الأب عن الإصلاح. محتاج دليل بصري على الشاشة، مش تيست راوت. |
| DATA-CARGO-VALUE | الإصلاح `87e53925` في `public/app.js` بس، والكوميت نفسه بيقول «من غير reqNew على السيرفر» — يعني السيرفر مابيرفضش الطلب من غير قيمة شحنة على الاتنين. مفيش سلوك سيرفر يفرّق. |
| SUPPLIER-QUOTE-UNUSED | الكوميت الوحيد بالاسم `55d10f67` تيست جديد بس (`test/supplier-quote-unused.test.js`) — صفر تغيير في كود الإنتاج. مفيش سلوك يتغيّر بين الأب والإصلاح. |
| INFRA-MONEY-MISSING | الكوميت الوحيد `83774a20` تيست جرد (`test/infra-money-wiring.test.js`) — صفر تغيير في كود الإنتاج. |
| INSURANCE-BEFORE-SPLIT | الإصلاح `0d8cf82a`/`11cadc67` اترجع بـ`2721c6f3` (قرار محمد ٢٥ ديسمبر ٩:٥٠م: التأمين مش بيتخصم من نصيب العربية). البند محتاج قرار: «ملغي» ولا لسه مطلوب. |
| PAYGATE-INDIVIDUAL-ONLY | مفيش كوميت إصلاح بالاسم. |
| POLICY-BLOCKED-TAX | مفيش كوميت إصلاح بالاسم. |
| SHIPMENT-ORDER-500 | مفيش كوميت إصلاح بالاسم (والشيت نفسه بيقول «كوميت الإصلاح مش محدد»). |
| DWELL-INVOICE-ONE-SYSTEM | مفيش كوميت إصلاح بالاسم. |

## ملاحظات تشغيل

- الهارنس محلي: `DZ_ENVGUARD_CI=1` بينشئ مجلد `dz-test-*` تحت /tmp وقاعدة SQLite لكل تشغيل. مفيش Postgres.
- التيستات مستقلة عن ترتيب الكوميتات: بتقرا الكود من الشجرة اللي بتشتغل فيها.
- `MISSING-TABLES` بيعمل قاعدته بنفسه (مخطط كامل ثم شيل الجدولين) وبعدها بيكلّم `db.js` الحقيقي — عشان كده بيفرّق بين الأب والإصلاح، بينما `_evharness` العادي بيرجع يعمل المخطط الكامل فيخفي العيب.
