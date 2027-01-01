'use strict';
// CREDIT-LIMIT-NOT-ON-PORTAL-PATH (المرحلة ٥): حد الائتمان موصول بمسار بوابة العميل كمان،
// مش بمسار المكتب بس. والعميل مايقدرش يكتب شرط دفع في جسم الطلب يفتح بيه البوابة.
const N = require('./_named')('CREDIT-LIMIT-NOT-ON-PORTAL-PATH');
const H = require('./_evharness').boot('j5-portalcredit');
const G = require('../createguard');
const D = H.D;
const thr = (fn) => { try { fn(); return null; } catch (e) { return e; } };
(async () => {
  H.ins('parties', { code: 'J5-PC', name: 'عميل تعدى حده', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  D.bump();
  const portalUser = { id: H.user('j5_portal', 'portal'), username: 'j5_portal', name: 'j5_portal', role: 'portal' };
  try { D.setSetting('collect', { service_stop_mode: 'warn' }); } catch (e) {}
  // ١) العميل بيكتب «كاش» في جسم الطلب — والشرط الحقيقي آجل ⇒ لازم يترفض من مسار البوابة
  const e1 = thr(() => G.guard('J5-PC', portalUser, { pay_terms: 'كاش' }, { value: 9000, where: 'portal.request_submit', payTerms: 'آجل ٣٠ يوم' }));
  N.ok(!!e1 && Number(e1.status) === 409, 'بوابة العميل: حد صفر + آجل ⇒ ٤٠٩ (كلام العميل مايفتحش البوابة)', e1 && (e1.status + ' ' + e1.code));
  // ٢) الشرط المحسوب على السيرفر كاش ⇒ يعدّي
  const e2 = thr(() => G.guard('J5-PC', portalUser, {}, { value: 9000, where: 'portal.request_submit', payTerms: 'كاش' }));
  N.ok(e2 === null, 'بوابة العميل: شرط كاش محسوب على السيرفر ⇒ يعدّي', e2 && (e2.status + ' ' + e2.message));
  // ٣) البوابة متوصلة على مسارات البوابة نفسها في الكود (مش مسار المكتب بس)
  const src = N.read('portal.js');
  const hits = (src.match(/createguard'\)\.guard\(/g) || []).length;
  N.ok(hits >= 2, 'portal.js بينادي حارس الإنشاء على مسارين على الأقل', 'hits=' + hits);
  N.ok(/where: 'portal\.request_submit'/.test(src) && /where: 'portal\.contract_order'/.test(src), 'المسارين معلّمين (request_submit · contract_order)', 'where labels missing');
  N.done();
})();
