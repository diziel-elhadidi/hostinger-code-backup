# PROVIDER-PENDING-TOTAL-MISMATCH — دليل

**الحالة دلوقتي:** مفتوح — متقاس على الأب · **الإصلاح: مش متقاس ومحتاج كود** (مستني قرار المحاسبة من main: هل «تحت التسوية» تشمل المورد اللي لسه مش معتمد؟)

## الأصل (بالكود)
- السطر: `compute.js:723` — `val = pending ? (N(o.sinv) || N(o.supplier_price)) : o.sinv` ⇒ بيعرض ٥٠٠٠.
- المجمّع: `compute.js:552` — `pending = Σ (p._pending ... o.sinv)` ⇒ بيعرض ٠، لأن `o.sinv = o._due && hasS ? ... : 0` (`compute.js:471`) و`_due=false` لأي نقلة اعتمادها «بانتظار الموافقة» (`approvalstate.js:26`).
- باقي بنود نفس المجمّع بتاخد القيمة الحقيقية: `b.s_total` لفواتير الإيجار المنتظرة، و`g.amt` للعطلات — البند الأول بس هو اللي بياخد `sinv` المصفّر.

## القياس
- الأب: `6466f44b3505e01e5659572d5316cfa2eadb6639` (`prod-live-20261217`)
- الإصلاح: — (مفيش)
- الأمر: `DZ_ENVGUARD_CI=1 node test/provider-pending-total-mismatch.money.behavior.test.js`
- ملف التيست: `test/provider-pending-total-mismatch.money.behavior.test.js`
- sha256: `cd11a161638e5fb2cd7d85685b6b29ce777ad04c11ad26bbc6a734b745c66c07`
- النتيجة على الأب: **12 ✓ · 1 ✗** — الفشل الوحيد `(د) المجمّع pending = ٥٠٠٠ زي السطر :: {"pending":0,"balance":0}`؛ السطر نفسه `hold=5000`، والرصيد ٠، و`payable_now` ٠، والتحكّم (نقلة معتمدة ومسوّاة) سطر `invoice=7000` و`pending=0` و`balance=7000`.
- النتيجة على الإصلاح: مش متقاس — محتاج كود.

## اتجاه الإصلاح المرشّح (مش منفّذ)
`compute.js:552`: أول بند في `pending` يبقى `(N(o.sinv) || N(o.supplier_price))` بدل `o.sinv`، زي السطر بالحرف. لو محمد قرر إن «تحت التسوية» متشملش المورد غير المعتمد، الاتجاه بيتقلب والسطر هو اللي يتصلّح (والسطر هو اللي اتعمل عشان يظهر — `9e30b8f5` مدمج في برود).
