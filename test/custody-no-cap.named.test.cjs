'use strict';
// CUSTODY-NO-CAP: عهدة تشغيل أكبر من السقف (الأقل بين ٦٠٪ من الأجرة والمتحصّل) لازم تترفض. النقلة هنا متحصّلها صفر.
const N = require('./_named')('CUSTODY-NO-CAP');
const H = require('./_evharness').boot('named-custody');
(async () => {
  H.ins('parties', { code: 'CD-C1', name: 'عميل', type: 'عميل مباشر', status: 'نشط' });
  H.ins('parties', { code: 'SP-C1', name: 'مورد', type: 'مورد', status: 'نشط' });
  H.ins('operations', { code: 'OP-C1', client: 'CD-C1', supplier: 'SP-C1', status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 10000, client_price: 10000, s_rate: 8000, tons: 1, c_cur: 'جنيه', s_cur: 'جنيه', approval: 'معتمد' });
  const ck = H.sess(H.user('named_boss', 'admin'));
  H.D.bump && H.D.bump();
  const r = await H.call('POST', '/api/custody', { cookie: ck, body: { date: '2026-12-21', operation: 'OP-C1', amount: 5000, side: 'المورد فقط', method: 'نقدي', status: 'مفتوحة' } });
  N.ok(r.status === 400 && /سقف|المتحصّل|العهدة/.test(r.body), 'عهدة ٥٠٠٠ على نقلة متحصّلها صفر بتترفض برسالة السقف', r.status + ' ' + r.body.slice(0, 180));
  const n = H.db.prepare("SELECT COUNT(*) n FROM custody WHERE operation='OP-C1'").get().n;
  N.ok(n === 0, 'مفيش عهدة اتسجلت', 'صفوف=' + n);
  N.done();
})();
