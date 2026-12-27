# fix/negative-take-silent-skip-1227 — NEGATIVE-TAKE-SILENT-SKIP

القاعدة: `6466f44b3505e01e5659572d5316cfa2eadb6639` · الأمر: `DZ_ENVGUARD_CI=1 node test/negative-take-silent-skip.money.behavior.test.js`

| البند | ملف التيست | sha256 | على الأب `6466f44b` | على الإصلاح |
|---|---|---|---|---|
| NEGATIVE-TAKE-SILENT-SKIP | `test/negative-take-silent-skip.money.behavior.test.js` | `de2288b04a7a2835949cfc8099bf854989d6c843992d56d93ae51a0cfcab9aeb` | 4✓ / 3✗ · exit 1 | 7✓ / 0✗ · exit 0 |

## العيب

`compute.js:462-463`: النتيجة بتتستخدم بس لو `_sp.ok`، كله جوه `try { } catch (e) { }` فاضي.
لما `pricelayer.splitPrice` يرفض التوزيع (نصيب ديزل سالب) النقلة بتفضل من غير `truck_take` و`dizel_take`
و`s_inv_base` و`s_vat_amt`، ومفيش أي علامة على الصف — شاشة النقلة بتوري خانات فاضية من غير سبب.

## الفيكستشر

نقلة `OP-S2` بسعر عميل ٢٠٠٠٠ (١٠٠٠ × ٢٠ طن) وعليها نسب على مستوى النقلة في `op_split`:
إداري ١٪ + عمولة ١٪ − وكيل ٢٠٪ ⇒ نصيب ديزل سالب. الفيكستشر بيتأكد بـ`SELECT COUNT(*)` على `operations` و`op_split`.

## الإصلاح

```js
else if (_sp && _sp.ok === false) { o.split_blocked = true; o.split_code = _sp.code || 'SPLIT_REJECTED'; o.split_reason = _sp.message || null; }
```
يعني النقلة بقت بتطلع معلّمة: `split_blocked=true` · `split_code='NEGATIVE_TAKE'` · `split_reason` فيه «نصيب ديزل -١٩٠٠ (…) — مرفوض قبل أي حساب تكلفة».

## الدليل

- على `6466f44b`: مفيش `split_code` ولا `split_reason` ولا `dizel_take` (الفحوص أ بتفشل).
- على الإصلاح: العلامة والكود والسبب موجودين، ومفيش نصيب سالب معروض.

## ريجريشن

`test/insurance-split.test.js`: 8 ناجح / 1 فاشل — **نفس نتيجة الأب بالحرف** (الفحص ٦، فشل قديم).
`test/tax-input-vat.test.js`: 6 ناجح / 0 فاشل.

## اللي متعملش

`INSURANCE-BEFORE-SPLIT` متلمسش. فرع `fix/negative-take-contract-1227` منفصل — ده بيبني على الرأس مباشرة.
