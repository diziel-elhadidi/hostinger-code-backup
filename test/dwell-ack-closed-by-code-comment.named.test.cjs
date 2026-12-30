'use strict';
// DWELL-ACK-CLOSED-BY-CODE-COMMENT: POST dwell-ack من العميل صاحب النقلة.
// ٢٨ ديسمبر ٢٠٢٦ (قرار main بعد تشخيص): المسار **مقفول نهائيًا** بـ410 ورسالة إن تأكيد العميل لكل علامة
// اتلغى، والبديل بلاغ على المرحلة من نفس الشاشة. التوقع القديم (مش 410) كان بيفترض إعادة فتح ملهاش قرار.
const N = require('./_named')('DWELL-ACK-CLOSED-BY-CODE-COMMENT');
const H = require('./_evharness').boot('named-dwack');
(async () => {
  H.ins('parties', { code: 'CD-W1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-W1', date: '2026-12-01', client: 'CD-W1', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-W1', offer: 'OF-W1', status: 'في الطريق', start_date: '2026-12-02', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('w_client', 'portal', { party: 'CD-W1', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('POST', '/api/portal/ops/OP-W1/dwell-ack', { cookie: ck, body: { stage: 'load_arrive' } });
  N.ok(r.status === 410, 'المسار مقفول نهائيًا بـ410', r.status + ' ' + r.body.slice(0, 160));
  N.ok(/اتلغى/.test(r.body) && /بلاغ/.test(r.body), 'الرسالة بتقول إن التأكيد اتلغى والبديل بلاغ على المرحلة', r.body.slice(0, 200));
  N.done();
})();
