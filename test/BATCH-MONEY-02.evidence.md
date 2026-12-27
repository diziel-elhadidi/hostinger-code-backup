# batch-money-02 — وكيل تيست الفلوس (٢٧ ديسمبر ٢٠٢٦)

فرع الدفعة: `batch-money-02` · القاعدة: `6466f44b3505e01e5659572d5316cfa2eadb6639`

## نتائج القياس على الرأس (مش اتجاهين — مفيش كوميت إصلاح)

| البند | ملف التيست | sha256 | النتيجة على 6466f44b | الحالة |
|---|---|---|---|---|
| PAYGATE-INDIVIDUAL-ONLY | `test/paygate-individual-only.money.behavior.test.js` | `6db8364d74946c5d3c1c8f6ef60344574c629cb26bec758841ddfa21c1ccd567` | 4✓ / 1✗ · exit 1 | **مفتوح — متقاس**: العيب قائم |
| INFRA-MONEY-MISSING | `test/infra-money-missing.money.behavior.test.js` | `05eb90aafa9c61e2df3e539408b05c5730d78695e597a9e5e140afc08765c1b3` | 3✓ / 0✗ · exit 0 | **مش متقاس**: الجرد اتعمل على فرع، ومفيش عيب على الرأس |

الأمر بالحرف: `DZ_ENVGUARD_CI=1 node test/<الملف>`

## PAYGATE-INDIVIDUAL-ONLY — العيب بالحرف

`POST /api/op-stages` {stage: 5} بجلسة تشغيل، `move_pay_gate_mode=block`، نقلة عليها عربون مستحق ومفيش تحصيل معتمد،
وعربية وسواق مسندين والعميل موافق على الشاحنة (عشان مفيش حاجز تاني يسبق):

- عميل «شركة» ⇒ ٢٠٠ (معفى فعلًا في `paygate.js` · `EXEMPT_CLASSES = ['شركة','مصنع']`).
- عميل «وكيل» ⇒ **٤٠٠ «مش هتتحرك قبل شروط التحرك: الديبوزيت متحصل»** — والقاعدة المطلوبة إن الوكيل يعدّي
  بحقل «قبول المالك شروط الدفع». الحقل نفسه مش موجود، والوكيل مش في قايمة الإعفاء.
- عميل «فرد» ⇒ ٤٠٠ «الديبوزيت متحصل» (السلوك الصح — التيست بيتأكد إنه فاضل زي ما هو).

يعني الفحص اللي بيفشل على الرأس هو (ب) وحده: `✗ (ب) عميل «وكيل» بيعدّي بوابة التحرك (قاعدة البند) :: 400 … الديبوزيت متحصل`.
ده تعريف «مفتوح — متقاس»: التيست بيثبت إن العيب موجود على برود دلوقتي.

## INFRA-MONEY-MISSING — اللي اتقاس

`GET /api/deposit-receipts` ⇒ ٢٠٠، `GET /api/payment-demands` ⇒ ٢٠٠، `GET /api/invoices` ⇒ ٢٠٠ (ضابط).
الموديولين اللي `grep require('./depositreceipts')` و`require('./paydemand')` مالقوهم بيتحمّلوا ديناميكيًا
وراوتهم شغال. الجرد على الرأس سليم ⇒ **مش متقاس**: الدليل المتاح جرد على فرع `83774a20`، مفيش عيب سلوكي على 6466f44b.

## DWELL-INVOICE-ONE-SYSTEM — محتاج كود (بناء، مش تيست)

على 6466f44b:
- `compute.js:379` لسه بيجمع `c_det` جوه `client_price` (`nolonC + c_overnight + c_det + c_road + c_div`) — يعني «c_det يتشال من الفاتورة» ماتنفذش.
- مفاتيح العطلة الستة (`free_load_hours · free_unload_hours · dwell_hour_fee_egp · dwell_block_hours · dwell_block_fee_egp · dwell_fee_scope`) موجودة في `meta.js` و`dwell.js`.
- مفتاح موافقة الإدارة **مش موجود خالص** (`grep dwell_approval` = صفر).
مفيش سلوك جديد يتقاس قبل ما الكود يتبني ⇒ «مش متقاس — محتاج كود».

## تحديث حالة بنود دفعة ١ بعد ردك

| البند | الحالة |
|---|---|
| EMPTY-INVOICE-NO-LEDGER | الإصلاح على الرأس (7✓/0✗ على 6466f44b) |
| MISSING-TABLES-SWALLOW-WRITES | الإصلاح على الرأس (5✓/0✗ على 6466f44b) |
| UJ-DEP-26-MOVE-WIRING | **مفتوح — متقاس** (التيست بيفشل على 6466f44b: 1✓/4✗) |
| UNSET-APPROVAL-DEFAULTS-TO-APPROVED | **مفتوح — متقاس** (التيست بيفشل على 6466f44b: 3✓/2✗) |
| BANK-ACCOUNT-ADD-FORM-MISSING · DATA-CARGO-VALUE | **مش متقاس** — الإصلاح في `public/app.js` بس، ومفيش تيست على 6466f44b بيثبت العيب (السيرفر بيرد ٢٠٠ في الحالتين). محتاج إثبات بصري على برود. |
| SUPPLIER-QUOTE-UNUSED · INFRA-MONEY-MISSING | **مش متقاس** — الكوميت الوحيد تيست جرد، صفر تغيير سلوك؛ والجرد نفسه سليم على الرأس. |
| INSURANCE-BEFORE-SPLIT | مستني قرار محمد (اتـrevert بـ`2721c6f3`). |
| SHIPMENT-ORDER-500 | مفيش كوميت إصلاح؛ لسه محتاج تحديد راوت «إنشاء طلب شحنة» اللي بيرجّع ٥٠٠. |
