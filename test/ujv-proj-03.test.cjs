'use strict';
// UJ-PROJ-03 — موظفي العميل والصلاحيات: العضو بيشوف على قدر صلاحياته بس
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-03');
const H = require('./_evharness').boot('ujv-proj03');
(async () => {
  const CL = 'CD-P3';
  H.ins('parties', { code: CL, name: 'شركة فريق', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('offers', { code: 'OF-P3', client: CL, client_name: 'شركة فريق', status: 'مرسل للعميل', market: 'نعم', approval: 'معتمد', date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, price: 5000, trucks_needed: 1, pay_terms: 'cash', quote_commission: 0, is_test: 0 });
  const PT = require('../portal');
  const mk = (name, perms) => { const id = H.user(name, 'portal', { party: CL, perms: JSON.stringify(perms) }); return { id, username: name, role: 'portal', party: CL, perms: JSON.stringify(perms) }; };
  const noReq = mk('p3_noreq', { member: true });
  const withReq = mk('p3_req', { member: true, requests: true });
  const noMoney = mk('p3_nomoney', { member: true, requests: true });
  const withMoney = mk('p3_money', { member: true, requests: true, accounts: true });
  const h1 = PT.home(noReq), h2 = PT.home(withReq), h3 = PT.home(noMoney), h4 = PT.home(withMoney);
  N.ok(Array.isArray(h1.requests), 'العضو بيرد عليه الصفحة بطلبات', (h1.requests || []).length);
  N.ok((h2.requests || []).some((x) => x.code === 'OF-P3'), 'عضو عنده requests بيشوف الطلب', (h2.requests || []).map((x) => x.code));
  const moneyOf = (h) => JSON.stringify((h.requests || [])[0] || {});
  N.ok(!/price/.test(moneyOf(h3)) || (h3.requests || [])[0].price == null, 'من غير accounts مفيش أسعار في الطلب', moneyOf(h3).slice(0, 120));
  N.ok((h4.requests || [])[0] && (h4.requests || [])[0].price != null, 'بصلاحية accounts السعر ظاهر', (h4.requests || [])[0] && (h4.requests || [])[0].price);
  N.ok(!!PT.permsOf(withReq) && typeof PT.permsOf(withReq) === 'object', 'permsOf بترجّع صلاحيات محسوبة للعضو', PT.permsOf(withReq));
  H.done();
})();
