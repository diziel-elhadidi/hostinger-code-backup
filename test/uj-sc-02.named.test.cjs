'use strict';
// UJ-SC-02: موظفي العميل كيان على السيرفر: إضافة وعرض من /api/client-employees
const N = require('./_named')('UJ-SC-02');
const H = require('./_evharness').boot('named-sc02');
(async () => {
  H.ins('parties', { code: 'CD-S1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const ck = 'c' + H.sess(H.user('named_sc', 'portal', { party: 'CD-S1', perms: JSON.stringify({ owner: true }) }));
  H.D.bump && H.D.bump();
  const body = { name: 'موظف أول', phone: '01000000011', perms: { 'order.create': true } };
  const r = await H.call('POST', '/api/client-employees', { cookie: ck, body, headers: { 'content-length': String(Buffer.byteLength(JSON.stringify(body))) } });
  N.ok(r.status === 200, 'العميل بيضيف موظف', r.status + ' ' + r.body.slice(0, 160));
  const l = await H.call('GET', '/api/client-employees', { cookie: ck });
  N.ok(l.status === 200 && /موظف أول/.test(l.body), 'الموظف ظاهر في القايمة', l.status + ' ' + l.body.slice(0, 160));
  N.done();
})();
