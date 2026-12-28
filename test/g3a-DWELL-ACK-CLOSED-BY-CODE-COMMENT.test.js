'use strict';
// DWELL-ACK-CLOSED-BY-CODE-COMMENT — تأكيد العميل على علامات الرحلة (dwell-ack) اتقفل بكود 410
// والدليل الوحيد تعليق في الكود. المطلوب: المسار بيرجع لمنطقه (مش 410) — أو قرار مكتوب من محمد.
const N = require('./_named')('DWELL-ACK-CLOSED-BY-CODE-COMMENT');
const H = require('./_evharness').boot('g3a-dwack');
(async () => {
  H.ins('parties', { code: 'CD-DW', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-DW', date: '2026-12-01', client: 'CD-DW', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-DW', offer: 'OF-DW', status: 'في الطريق', start_date: '2026-12-02', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('dw_client', 'portal', { party: 'CD-DW', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('POST', '/api/portal/ops/OP-DW/dwell-ack', { cookie: ck, body: { stage: 'load_arrive' } });
  N.ok(r.status !== 410, 'المسار مش مقفول بكود 410', r.status + ' ' + r.body.slice(0, 200));
  N.ok(r.status === 200 || r.status === 400, 'الرد من منطق المسار نفسه (200 أو 400 مرحلة)', r.status + ' ' + r.body.slice(0, 200));
  N.done();
})();
