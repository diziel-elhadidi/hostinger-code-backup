# fix/negative-take-contract-1227 — NEGATIVE-TAKE-CONTRACT-BYPASS

القاعدة: `6466f44b3505e01e5659572d5316cfa2eadb6639`

| البند | ملف التيست | sha256 | على الأب `6466f44b` | على الإصلاح |
|---|---|---|---|---|
| NEGATIVE-TAKE-CONTRACT-BYPASS | `test/negative-take-guard.money.behavior.test.js` | `14f47130e710b71b288b44e589c65398ef14f8b01c5bcb95265e3339d5189a78` | 1✓ / 1✗ · exit 1 | 2✓ / 0✗ · exit 0 |

الأمر بالحرف: `DZ_ENVGUARD_CI=1 node test/negative-take-guard.money.behavior.test.js`

## الإصلاح

`pricelayer.js`: حارس «ممنوع نصيب ديزل سالب» كان **جوه فرع `else` بس**، ففرع العقد (`r.key === 'contract'`)
كان بيحسب `dizel_take = base − cost − agent` وبيرجع `ok:true` من غير فحص.
الحارس اتشال من الفرع واتحط **مرة واحدة بعد الفرعين**، بنفس الكود والرسالة:

```js
if (dizel_take != null && dizel_take < -1e-9) {
  return { ok: false, code: 'NEGATIVE_TAKE', case: r.key, price: P, admin, comm, agent, dizel_take, cost_budget,
    message: 'هذا التوزيع يجعل نصيب ديزل ' + dizel_take + ' (' + r.label + ') — مرفوض قبل أي حساب تكلفة' };
}
```

الحالة الوحيدة اللي بتعدّي: `dizel_take >= 0` (أو `null` — عقد من غير تكلفة).

## الدليل

- على `6466f44b`: `splitPrice(10000,'contract',9900,0,{agent_pct:0.20})` ⇒ `{ok:true, dizel_take:-1900}` ⇒ الفحص (ب) بيفشل.
- على الإصلاح: نفس النداء ⇒ `{ok:false, code:'NEGATIVE_TAKE'}` ⇒ الفحص (ب) بينجح.
- «single» بيفضل مرفوض على الاتنين (الفحص أ).

## ريجريشن

`test/insurance-split.test.js`: **8 ناجح / 1 فاشل** — ونفس النتيجة بالحرف على الأب `6466f44b` (الفحص ٦ «نصيب ديزل موجب دايمًا ومجموع الأطراف = الفاتورة − التأمين (تلات حالات)»).
يعني الفشل **موجود قبل الإصلاح** ومش من التغيير. (وده كمان بيثبت إن فرع العقد السالب مش مغطى بحارس.)
`test/tax-input-vat.test.js`: ناجح على الإصلاح.
`test/trip-split-87-8-5.test.js`: بيقف بـ«FAIL(بيئة)» في الصندوق (envguard بيرفض المكان) — مش متقاس هنا.

## اللي متعملش

- `compute.js` (NEGATIVE-TAKE-SILENT-SKIP): **متلمسش** — هيبني على فرع تاني زي ما الأب طلب.
- `INSURANCE-BEFORE-SPLIT`: متلمسش (مستني قرار محمد).
