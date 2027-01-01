'use strict';
// CREDIT-STATUS-409 (المرحلة ٥): رفض الائتمان = ٤٠٩ + كود CREDIT_LIMIT — والـ٤٠٠ محجوز للبيانات الناقصة.
const N = require('./_named')('CREDIT-STATUS-409');
const H = require('./_evharness').boot('j5-409');
const G = require('../createguard');
const D = H.D;
(async () => {
  H.ins('parties', { code: 'J5-409', name: 'عميل حده صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  D.bump();
  const clerk = { id: H.user('j5_409', 'sales'), username: 'j5_409', name: 'j5_409', role: 'sales' };
  try { D.setSetting('collect', { service_stop_mode: 'warn' }); } catch (e) {}
  let e = null;
  try { G.guard('J5-409', clerk, { pay_terms: 'آجل ٣٠ يوم' }, { value: 9000, where: 'test.j5.409' }); } catch (x) { e = x; }
  N.ok(!!e && Number(e.status) === 409, 'رفض الائتمان ٤٠٩ مش ٤٠٠', e && (e.status + ' ' + e.code));
  N.ok(!!e && String(e.code || '') === 'CREDIT_LIMIT', 'الكود CREDIT_LIMIT', e && e.code);
  const okCash = (() => { try { G.guard('J5-409', clerk, { pay_terms: 'كاش' }, { value: 9000, where: 'test.j5.409' }); return true; } catch (x) { return false; } })();
  N.ok(okCash, 'نفس العميل بشرط كاش بيعدّي (الـ٤٠٩ للائتمان بس)', okCash);
  N.done();
})();
