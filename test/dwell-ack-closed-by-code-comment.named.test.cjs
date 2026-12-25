'use strict';
// DWELL-ACK-CLOSED-BY-CODE-COMMENT: POST dwell-ack من العميل صاحب النقلة مايرجعش 410 (أمر إعادة الفتح).
const N = require('./_named')('DWELL-ACK-CLOSED-BY-CODE-COMMENT');
const H = require('./_evharness').boot('named-dwack');
(async () => {
  H.ins('parties', { code: 'CD-W1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-W1', date: '2026-12-01', client: 'CD-W1', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-W1', offer: 'OF-W1', status: 'في الطريق', start_date: '2026-12-02', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('w_client', 'portal', { party: 'CD-W1', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('POST', '/api/portal/ops/OP-W1/dwell-ack', { cookie: ck, body: { stage: 'load_arrive' } });
  N.ok(r.status !== 410, 'المسار مش مقفول بـ410', r.status + ' ' + r.body.slice(0, 160));
  N.ok(r.status === 200 || r.status === 400, 'الرد من منطق المسار نفسه (200 أو 400 مرحلة)', r.status + ' ' + r.body.slice(0, 160));
  N.done();
})();
