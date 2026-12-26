'use strict';
// ============================================================================
// GUARDS-MONEY-BLOCK-BEFORE-SAVE — الحراس اللي بترفض العمليات المالية لازم ترفض **قبل** أي كتابة.
//   أمر محمد 266791059 (٢٦ ديسمبر): «التأكيد على الحراس يكون بتيست بيعد الصفوف قبل وبعد الرفض —
//   ده الدليل، مش ترتيب السطور».
//   كل حالة: بنعمل العملية اللي الحارس بيرفضها، ونتأكد إن (١) الرد رفض و(٢) عدد الصفوف في الجدول
//   المعني زي ما هو.
//   node test/guards-money-block-before-save.named.test.cjs
// ============================================================================
const { N, H, api, create, show } = require('./_planapi')('GUARDS-MONEY-BEFORE-SAVE');
const D = H.D;

const count = (t) => D.db.prepare('SELECT COUNT(*) c FROM ' + t).get().c;

(async () => {
  // ---- (١) transportplans.js:412 — createguard قبل إنشاء العرض من الخطة ----
  D.setSetting('defaults', { pay_terms: 'آجل بعدد أيام', project_terms: { pay_terms: 'آجل بعدد أيام', credit_days: 30 } });
  const a = await create();
  const before = { offers: count('offers'), ops: count('operations') };
  const o = await api('POST', '/' + a.id + '/order', {});
  const after = { offers: count('offers'), ops: count('operations') };
  N.ok(o.status === 409, 'transportplans:412 — الحارس بيرفض (٤٠٩)', show(o));
  N.ok(after.offers === before.offers, 'transportplans:412 — عدد العروض زي ما هو (' + before.offers + ' ⇒ ' + after.offers + ')', after.offers);
  N.ok(after.ops === before.ops, 'transportplans:412 — عدد النقلات زي ما هو (' + before.ops + ' ⇒ ' + after.ops + ')', after.ops);

  // ---- (٢) نفس المسار بشروط كاش ⇒ بيعدّي وبيعمل عرض واحد (يعني اللي فوق رفض حقيقي مش عطل) ----
  D.setSetting('defaults', { pay_terms: 'فوري', project_terms: { pay_terms: 'فوري', credit_days: 0 } });
  const b = await create();
  const b0 = count('offers');
  const ok1 = await api('POST', '/' + b.id + '/order', {});
  const b1 = count('offers');
  N.ok(ok1.status === 200 && b1 === b0 + 1, 'نفس المسار بشروط كاش ⇒ ٢٠٠ وعرض واحد اتسجل (' + b0 + ' ⇒ ' + b1 + ')', show(ok1));

  N.done();
})();
