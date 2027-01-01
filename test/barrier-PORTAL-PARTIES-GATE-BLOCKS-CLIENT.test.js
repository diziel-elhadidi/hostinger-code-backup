'use strict';
// ============================================================================
// test/barrier-PORTAL-PARTIES-GATE-BLOCKS-CLIENT.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «بحساب qa.client، صفحات #/order و#/shipment و#/bol في بوابة العميل بترجع
//   «هذه الصفحات لحسابات الأطراف فقط» — العميل مش قادر يشوف رحلته ولا بوليصلته».
//   الفحص على الراوتات الحقيقية بحساب عميل حقيقي (role=portal + party).
//   node test/barrier-PORTAL-PARTIES-GATE-BLOCKS-CLIENT.test.js
// ============================================================================
const B = require('./_barrier').boot('portal-parties-gate');
const T = require('./_barrier').harness('PORTAL-PARTIES-GATE-BLOCKS-CLIENT');

const code = B.ins('parties', { code: 'CD-P1', name: 'عميل بوابة', type: 'عميل مباشر', status: 'نشط', phone: '01000009222' });
const uid = B.user('p1-client', 'portal', { party: 'CD-P1', phone: '01000009222' });
const sid = B.sess(uid);
const cookie = 'csid=' + sid;

(async () => {
  const calls = [
    ['GET', '/api/portal/requests/OP-NOPE', 'صفحة الطلب (#/order)'],
    ['GET', '/api/portal/bols', 'البوالص (#/bol)'],
    ['GET', '/api/portal/home', 'الرئيسية (#/shipment)'],
    ['GET', '/api/portal/statement', 'كشف الحساب'],
  ];
  for (const [m, url, label] of calls) {
    const r = await B.call(m, url, { cookie });
    const body = String(r.body || '');
    T.ok(r.status !== 403, label + ' → مش ٤٠٣ «حسابات الأطراف فقط»', r.status + ' ' + body.slice(0, 160));
    T.ok(!/لحسابات الأطراف فقط/.test(body), label + ' → مفيش رسالة «لحسابات الأطراف فقط»', body.slice(0, 160));
    // الصفحة بترجع ٢٠٠ أو ٤٠٤ «مش موجود» — المهم إنها مش ٤٠٣ بوابة أطراف
    T.ok(r.status === 200 || r.status === 404, label + ' → ٢٠٠/٤٠٤ مش ٤٠٣', r.status + ' ' + body.slice(0, 160));
  }
  T.done();
})();
