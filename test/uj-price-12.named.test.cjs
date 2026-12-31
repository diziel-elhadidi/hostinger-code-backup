'use strict';
// UJ-PRICE-12: طلبات سعر الموردين بتظهر بنود متابعة تلقائي (من غير مكالمات)
const N = require('./_named')('UJ-PRICE-12');
const H = require('./_evharness').boot('named-price12');
(async () => {
  H.ins('supplier_quotes', { code: 'SPQ-N1', offer: 'OP-N', supplier: 'SP-1', status: 'بانتظار الرد', deadline: new Date(Date.now() + 72000000).toISOString(), requested_by: 'sales1', requested_name: 'مبيعات', requested_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  const ck = H.sess(H.user('named_boss', 'admin'));
  const r = await H.call('GET', '/api/followups', { cookie: ck });
  let row = null; try { row = H.db.prepare("SELECT * FROM followups WHERE evidence='supplier_quote:SPQ-N1'").get(); } catch (e) { }
  N.ok(!!row, 'طلب السعر بقى بند متابعة', r.status + ' ' + r.body.slice(0, 160));
  N.done();
})();
