'use strict';
// ============================================================================
// test/negative-take-guard.money.behavior.test.js
// NEGATIVE_TAKE — حارس «ممنوع نصيب ديزل سالب» في pricelayer.splitPrice
//
// الحارس (pricelayer.js:507) بيرفض أي توزيع يطلع فيه نصيب ديزل سالب:
//   return { ok:false, code:'NEGATIVE_TAKE', ... }
// و`compute.js:463` بينادي splitPrice وبيستخدم النتيجة بس لو `_sp.ok` — من غير أي علامة لما تترفض.
//
// التيست بيقيس تلات حاجات على الكود الحالي (6466f44b):
//   (أ) توزيع «single» بنسب بتخلي نصيب ديزل سالب ⇒ مرفوض بكود NEGATIVE_TAKE
//   (ب) نفس الحالة على «contract» ⇒ **لازم تترفض كمان** (الحارس مش متطبّق على فرع العقد)
//   (ج) لما الحارس يرفض: compute بيسكت (سطر 463) — مقيس بقراءة الكود، مسجّل كبند NEGATIVE-TAKE-SILENT-SKIP
// ============================================================================
const H = require('./_evharness').boot('negtake-money');
const D = H.D;
const now = D.now();
const P = require('../pricelayer');

// (أ) + (ب): نفس الأرقام، الحالة بتفرق
const PRICE = 10000;
const OVERRIDE = { admin_pct: 0.01, comm_pct: 0.01, agent_pct: 0.20 };   // ١٪ + ١٪ − ٢٠٪ ⇒ نصيب ديزل سالب

const single = P.splitPrice(PRICE, 'single', null, 0, OVERRIDE);
H.ok(single && single.ok === false && single.code === 'NEGATIVE_TAKE',
  '(أ) «single» بنصيب سالب مرفوض بكود NEGATIVE_TAKE', JSON.stringify({ ok: single && single.ok, code: single && single.code, dizel: single && single.dizel_take }));

const contract = P.splitPrice(PRICE, 'contract', 9900, 0, OVERRIDE);   // ١٠٠٠٠ − ٩٩٠٠ − وكيل = سالب
H.ok(contract && contract.ok === false && contract.code === 'NEGATIVE_TAKE',
  '(ب) «contract» بنصيب سالب مرفوض كمان — الحارس لازم يكون عام', JSON.stringify({ ok: contract && contract.ok, code: contract && contract.code, dizel: contract && contract.dizel_take }));

// (ج) NEGATIVE-TAKE-SILENT-SKIP — مقيس بقراءة الكود مش بفيكستشر:
// compute.js:463 `if (_sp && _sp.ok) { ... }` جوه `try { } catch (e) { }` فاضي — لما التوزيع يترفض،
// truck_take/dizel_take/s_inv_base/s_vat_amt مابيتحسبوش ومفيش أي علامة على النقلة. (اتسجل كبند عند الأب.)

H.done();
