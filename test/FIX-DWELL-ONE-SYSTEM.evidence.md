# fix/dwell-one-system-1227 — DWELL-INVOICE-ONE-SYSTEM

القاعدة: `6466f44b3505e01e5659572d5316cfa2eadb6639` · الأمر: `DZ_ENVGUARD_CI=1 node test/dwell-invoice-one-system.money.behavior.test.js`

| البند | ملف التيست | sha256 | على الأب `6466f44b` | على الإصلاح |
|---|---|---|---|---|
| DWELL-INVOICE-ONE-SYSTEM | `test/dwell-invoice-one-system.money.behavior.test.js` | `6ab33e381964e56ef48d67968282745c048da37fb398ed91f9f56ea3ee1149d5` | 5✓ / 2✗ · exit 1 | 7✓ / 0✗ · exit 0 |

## الفيكستشر (اللي كان واقف قبل كده)

`detHoursRec = det_load_hours > 0 || det_unload_hours > 0` — ولما يكون false بيروح لمسار الأيام.
وشرط التفعيل `o.det_status === M.DET_OK` و`M.DET_OK = 'معتمدة'` (مؤنث — مش 'معتمد').
الفيكستشر: `det_on='التحميل' · det_load_days=10 · det_review='معتمدة' · c_det_rate=1000` ⇒ **c_det = ١٠٠٠٠** (مؤكد بـSELECT على الحساب).
ونقلة على النظام الجديد: `dwell_system='dwell_fee' · dwell_fee_review='معتمد' · dwell_fee_approved_egp=2000` · سعر عميل ٢٠٠٠٠.

## العيب على الأب

- `client_price = 30000` (٢٠٠٠٠ + c_det ١٠٠٠٠) — العطلة القديمة متجمّعة جوه السعر.
- الفاتورة: `subtotal = 22600` (٢٠٠٠٠ − c_det + إداري ٦٠٠ + سطر عطلة معتمد ٢٠٠٠) ⇒ **الفاتورة أقل من سعر العميل بـ٧٤٠٠**.

## الإصلاح

1. `compute.js`: على نقلات `dwell_system='dwell_fee'` مفيش `c_det` يتجمّع في `client_price` — العطلة من `dwell.js` بس.
2. `invoices.js` (`linesFor`): كان بيشيل `c_det` من وعاء الفاتورة لأن `client_price` كان ضامّه؛ بقى مابيشيلهوش على نقلات `dwell_fee`.

## النتيجة على الإصلاح

`client_price = 20000` · سطر عطلة واحد = ٢٠٠٠ (بمبلغ اعتماد الأدمن) · `subtotal − client_price = 2600` = العطلة المعتمدة ٢٠٠٠ + الإداري ٦٠٠. الأرقام متسقة والنظام واحد.

## ريجريشن

- `test/uj-empty-invoice-no-ledger.test.js`: **5✓ / 2✗** — **نفس النتيجة بالحرف على الأب** (فشل قديم: «صف الفاتورة موجود» و«رصيد العميل»).
- `test/insurance-split.test.js`: 8 ناجح / 1 فاشل — نفس نتيجة الأب.
- `test/tax-input-vat.test.js`: 6/0 ناجح.

## اللي متعملش

مفتاح «موافقة الإدارة» مش محتاج إضافة: `dwell.feeInvoiceLine` بيشتغل بس لما `dwell_fee_review = 'معتمد'` و`dwell_fee_approved_egp > 0` (اعتماد مسجّل في `dwell.approveFee`).
`INSURANCE-BEFORE-SPLIT` متلمسش.
