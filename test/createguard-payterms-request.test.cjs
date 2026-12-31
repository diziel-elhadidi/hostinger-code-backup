'use strict';
// CREATE-GUARD-PAYTERMS — شرط الدفع بيتقرا من جسم الطلب (٢٥ ديسمبر ٢٠٢٦، مراجعة كلود + أمر محمد ١١:٣٦م).
//   العيب اللي كان: البوابة كانت بتاخد payTerms من بارامتر المنادي بس، ومفيش مسار من الـ٩ بيبعته،
//   فعميل حده صفر وبيدفع كاش كان بيترفض — العميل الكاش بيتقفل عليه الطلب.
//   ١) حده صفر + «كاش» ⇒ يعدّي
//   ٢) حده صفر + «آجل ٣٠ يوم» ⇒ ٤٠٩
//   ٣) حده صفر + بلا شرط دفع ⇒ يعدّي — قرار محمد ٣٠ ديسمبر ٢٠٢٦: «شرط الدفع غير المحدد = كاش»
//      (شاهد متسق: test/credit-gate-cash-1230.test.js بند ٥ «بلا شرط ⇒ بيعدّي» ٨/٠)
//   ٤) حده ٥٠٠٠ + طلب ٩٠٠٠ + «كاش» ⇒ يعدّي (كاش مالوش حد ائتماني)
//   ٥) حده ٥٠٠٠ + طلب ٩٠٠٠ + «آجل» ⇒ ٤٠٩
//   ٦) سطر التدقيق credit_block فيه شرط الدفع
//
//   node test/createguard-payterms-request.test.cjs
const N = require('./_named')('CREATE-GUARD-PAYTERMS');
const H = require('./_evharness').boot('createguard-payterms');
const G = require('../createguard');
const thr = (fn) => { try { fn(); return null; } catch (e) { return e; };
};
(async () => {
  H.ins('parties', { code: 'GP-ZERO', name: 'عميل حده صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  H.ins('parties', { code: 'GP-CRED', name: 'عميل بحد ٥٠٠٠', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 5000, is_test: 0 });
  H.D.bump();
  const clerk = { id: H.user('gp_clerk', 'sales'), username: 'gp_clerk', name: 'gp_clerk', role: 'sales' };
  try { H.D.setSetting('collect', { service_stop_mode: 'warn' }); } catch (e) {}

  // ١) صفر + كاش ⇒ يعدّي
  const e1 = thr(() => G.guard('GP-ZERO', clerk, { pay_terms: 'كاش' }, { value: 9000, where: 'test.payterms' }));
  N.ok(e1 === null, 'عميل حده صفر وبيدفع كاش ⇒ الطلب يعدّي', e1 && (e1.status + ' ' + e1.message));

  // ٢) صفر + آجل ⇒ ٤٠٩
  const e2 = thr(() => G.guard('GP-ZERO', clerk, { pay_terms: 'آجل ٣٠ يوم' }, { value: 9000, where: 'test.payterms' }));
  N.ok(!!e2 && Number(e2.status) === 409, 'عميل حده صفر وبيدفع آجل ⇒ ٤٠٩', e2 && (e2.status + ' ' + e2.message));

  // ٣) صفر + بلا شرط ⇒ كاش ⇒ يعدّي (قرار ٣٠ ديسمبر: غير المحدد = كاش)
  const e3 = thr(() => G.guard('GP-ZERO', clerk, {}, { value: 9000, where: 'test.payterms' }));
  N.ok(e3 === null, 'عميل حده صفر وبلا شرط دفع ⇒ كاش ⇒ يعدّي (قرار ٣٠ ديسمبر)', e3 && (e3.status + ' ' + e3.message));

  // ٤) حد ٥٠٠٠ + ٩٠٠٠ كاش ⇒ يعدّي
  const e4 = thr(() => G.guard('GP-CRED', clerk, { pay_terms: 'كاش' }, { value: 9000, where: 'test.payterms' }));
  N.ok(e4 === null, 'طلب ٩٠٠٠ على حد ٥٠٠٠ بشرط كاش ⇒ يعدّي', e4 && (e4.status + ' ' + e4.message));

  // ٥) حد ٥٠٠٠ + ٩٠٠٠ آجل ⇒ ٤٠٩
  const e5 = thr(() => G.guard('GP-CRED', clerk, { pay_terms: 'آجل ٣٠ يوم' }, { value: 9000, where: 'test.payterms' }));
  N.ok(!!e5 && Number(e5.status) === 409 && /(?:الحد|الجدارة) الائتمانية/.test(String(e5.message || '')), 'نفس الطلب بشرط آجل ⇒ ٤٠٩ «الحد الائتماني»', e5 && (e5.status + ' ' + e5.message));

  // ٦) التدقيق فيه شرط الدفع
  const a = H.db.prepare("SELECT detail FROM audit WHERE action='credit_block' AND code='GP-CRED' ORDER BY id DESC LIMIT 1").get();
  N.ok(!!a && /pay_terms/.test(String(a.detail || '')) && /آجل/.test(String(a.detail || '')), 'سطر credit_block فيه شرط الدفع اللي اتبعت', a && String(a.detail).slice(0, 160));

  N.done();
})();
