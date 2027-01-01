'use strict';
// UJ-ROLES-ALLOWS — roles.allows موجودة وبتشتغل، وقرار الأقساط مابيرجعش ٥٠٠ بسببها.
const DIR = require('./_drill').mk('p03allows-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03allows');
const R = require('../roles');
const M = require('../meta');

H.ok(typeof R.allows === 'function', 'UJ-ROLES-ALLOWS: roles.allows موجودة ومصدَّرة');
const defs = Object.values(M.entities || {});
const def = defs.find((d) => d && Array.isArray(d.read)) || defs[0];
H.ok(!!def, 'UJ-ROLES-ALLOWS: لقينا تعريف كيان من meta.entities');
H.ok(R.allows({ role: 'admin' }, def, 'read') === true, 'UJ-ROLES-ALLOWS: admin بيقرا');
H.ok(R.allows({ role: 'operations' }, def, 'delete') === false, 'UJ-ROLES-ALLOWS: دور عادي ممنوع يحذف');
let threw = null; try { R.allows({ role: 'sales_mgr' }, def, 'read'); } catch (e) { threw = e; }
H.ok(!threw, 'UJ-ROLES-ALLOWS: مدير قسم (دور محوَّل) مايكسرش الدالة', threw && threw.message);

(async () => {
  const uid = H.user('staff_inst1', 'operations');
  const r = await H.call('POST', '/api/offers/NOPE-P03/installment-decision', { cookie: H.sess(uid), body: { decision: 'approve', count: 3 } });
  H.ok(r.status !== 500, 'UJ-ROLES-ALLOWS: مسار قرار الأقساط مابيرجعش ٥٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  H.done();
})();
