# batch-money-03 — NEGATIVE_TAKE (تغطية + عيبين)

القاعدة: `6466f44b3505e01e5659572d5316cfa2eadb6639` · الأمر: `DZ_ENVGUARD_CI=1 node test/negative-take-guard.money.behavior.test.js`

| البند | ملف التيست | sha256 | النتيجة على 6466f44b |
|---|---|---|---|
| NEGATIVE_TAKE (تغطية الحارس) | `test/negative-take-guard.money.behavior.test.js` | `14f47130e710b71b288b44e589c65398ef14f8b01c5bcb95265e3339d5189a78` | 1✓ / 1✗ · exit 1 |

## (أ) الحارس شغال على «single» — تغطية

`pricelayer.splitPrice(10000, 'single', null, 0, {admin_pct:0.01, comm_pct:0.01, agent_pct:0.20})`
⇒ `{ ok:false, code:'NEGATIVE_TAKE' }`. الفحص ده **بينجح** على الرأس.

**اتجاهين غير متاح هنا:** الحارس موجود من أول ظهور للملف في التاريخ — `git log --all -S'NEGATIVE_TAKE'`
بيرجع كوميت واحد بس: `f18b6d55` (snapshot الحالة الشغّالة على dashboard.diziel.app بتاريخ ٢٠٢٦-١٢-١٣).
مفيش كوميت قبله فيه `pricelayer.js` من غير الحارس، فمفيش «أب بيفشل» حقيقي — التغطية اتجاه واحد بالضرورة.

## (ب) عيب: الحارس مش متطبّق على فرع العقد — NEGATIVE-TAKE-CONTRACT-BYPASS

`pricelayer.js:496-511`: الحارس `if (dizel_take < -1e-9) return { ok:false, code:'NEGATIVE_TAKE' }` **جوه فرع `else` بس**.
فرع `r.key === 'contract'` بيحسب `dizel_take = base - c - agent` و**بيرجع `ok:true` من غير فحص**.

الدليل على الرأس: `splitPrice(10000, 'contract', 9900, 0, {admin_pct:0.01, comm_pct:0.01, agent_pct:0.20})`
⇒ `{ ok:true, dizel_take:-1900 }` — نصيب ديزل **سالب ١٩٠٠** وبيعدّي كتوزيع سليم.
الفحص (ب) في التيست بيفشل على 6466f44b بالظبط عشان كده.

الأثر: أي نقلة «عقد» تكلفتها قريبة من سعر العميل بتطلع نصيب ديزل سالب وبيتحسب في الأرقام (توزيع الأطراف ومجموعهم).

## (ج) NEGATIVE-TAKE-SILENT-SKIP — بند جديد (مقيس بقراءة الكود)

`compute.js:462-463`:
```
const _sp = require('./pricelayer').splitPrice(...);
if (_sp && _sp.ok) { o.truck_take = ...; o.dizel_take = ...; o.s_inv_base = round2(_sp.cost_budget); o.s_vat_amt = ...; }
```
كله جوه `try { ... } catch (e) { }` **فاضي**. لما التوزيع يترفض (`ok:false`)، النقلة بتفضل من غير
`truck_take` و`dizel_take` و`s_inv_base` و`s_vat_amt`، ومفيش أي علامة (`take_blocked`/`split_code`) على الصف.
يعني شاشة النقلة بتوري خانات فاضية من غير سبب.

مفيش فيكستشر بيثبت العيب ده لحد دلوقتي — محتاج ضبط نسب على مستوى النقلة (tripsplit override) عشان التوزيع يترفض
جوه `compute`. مسجّل كبند منفصل عند الأب.
