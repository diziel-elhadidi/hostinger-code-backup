'use strict';
// DWELL-ACK-CLOSED-BY-CODE-COMMENT — ملغي بقرار: محمد وافق ١٩ ديسمبر على إلغاء تأكيد العميل لكل علامة
// واستبداله بالبلاغ على المرحلة (قرار موثّق ومطبّق في dwell.js). الفحص بيتأكد إن الإلغاء مطبّق برسالة
// واضحة بتحوّل العميل للبلاغ — مش ٤٠٤ صامت ولا علامة شغالة بالغلط.
const N = require('./_named')('DWELL-ACK-CLOSED-BY-CODE-COMMENT');
const H = require('./_evharness').boot('g3a-dwack');
(async () => {
  H.ins('parties', { code: 'CD-DW', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-DW', date: '2026-12-01', client: 'CD-DW', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-DW', offer: 'OF-DW', status: 'في الطريق', start_date: '2026-12-02', approval: 'معتمد', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('dw_client', 'portal', { party: 'CD-DW', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('POST', '/api/portal/ops/OP-DW/dwell-ack', { cookie: ck, body: { stage: 'load_arrive' } });
  N.ok(r.status === 410, 'المسار مقفول بقرار (410)', r.status);
  N.ok(/DWELL_ACK_REMOVED/.test(r.body), 'الكود DWELL_ACK_REMOVED ظاهر', r.body.slice(0, 160));
  N.ok(/بلاغ/.test(r.body), 'الرسالة بتحوّل العميل للبلاغ على المرحلة', r.body.slice(0, 200));
  const rep = await H.call('POST', '/api/portal/ops/OP-DW/dwell-report', { cookie: ck, body: { stage: 'load_arrive', details: 'التحميل اتأخر ساعتين' } });
  N.ok(rep.status === 200 || rep.status === 400, 'مسار البلاغ شغال كبديل', rep.status + ' ' + rep.body.slice(0, 160));
  N.done();
})();
