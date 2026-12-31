'use strict';
// test/uj-sec-docexist-http.test.js — UJ-SEC-DOCEXIST على مستوى HTTP (قاعدة BR-35: بند أمني دليله تيست HTTP، مش regex على نص الكود)
//
// العيب: POST /api/doc-requests كان بيرد برسائل مختلفة:
//   «النقلة غير موجودة» / «هذه النقلة ليست لك» / «هذا المستند ليس تابعًا لهذه النقلة»
//   وده أوراكل: أي حد يجرّب أرقام يعرف منها النقلة موجودة ولا لأ، ومين صاحبها.
// الإصلاح (docacl.js:341-345): التلاتة بيرجعوا نفس الرد ٤٠٤ «الطلب غير متاح» — والرفض لسه بيتسجل.
//
// التيست بيقيس ردود السيرفر نفسه (HTTP) عبر هارنس الأحداث، مش نص الكود.
// التشغيل: node test/uj-sec-docexist-http.test.js
const H = require('./_evharness').boot('docexist');

(async () => {
  // سواقين، كل واحد على نقلة. الرخصة على DR-1 (صاحب OP-SEC-1).
  H.ins('drivers', { code: 'DR-SEC-1', name: 'سواق أول', phone: '01000000901', status: 'نشط', approval: 'معتمد' });
  H.ins('drivers', { code: 'DR-SEC-2', name: 'سواق تاني', phone: '01000000902', status: 'نشط', approval: 'معتمد' });
  const OP1 = H.ins('operations', { code: 'OP-SEC-1', driver: 'DR-SEC-1', status: 'جاري التنفيذ', start_date: '2026-12-20' });
  const OP2 = H.ins('operations', { code: 'OP-SEC-2', driver: 'DR-SEC-2', status: 'جاري التنفيذ', start_date: '2026-12-20' });
  const ATT = H.ins('attachments', { entity: 'drivers', ref_code: 'DR-SEC-1', kind: 'رخصة قيادة', name: 'lic.jpg', stored: 'x' });

  const u1 = H.user('drsec1', 'driver', { party: 'DR-SEC-1', phone: '01000000901', phone_verified: 1 });
  const u2 = H.user('drsec2', 'driver', { party: 'DR-SEC-2', phone: '01000000902', phone_verified: 1 });
  const c1 = H.sess(u1), c2 = H.sess(u2);

  const ask = (opId, cookie) => H.call('POST', '/api/doc-requests', {
    cookie,
    body: { operation_id: opId, attachment_id: Number(ATT), reason: 'محتاج أراجع الرخصة' }
  });

  const own = await ask(Number(OP1), c1);        // صاحب الرخصة على نقلته
  const other = await ask(Number(OP1), c2);      // نقلة مش بتاعته
  const missing = await ask(999999, c2);         // نقلة مش موجودة أصلاً
  const notOnTrip = await ask(Number(OP2), c2);  // المستند مش تابع للنقلة دي

  H.ok(own.status === 200 && !!(own.json && own.json.ok), 'صاحب الرخصة بيطلب على نقلته ⇒ ٢٠٠', own.status + ' ' + String(own.body).slice(0, 160));
  H.ok(other.status === 404, 'نقلة مش بتاعتك ⇒ ٤٠٤', other.status);
  H.ok(missing.status === 404, 'نقلة مش موجودة ⇒ ٤٠٤', missing.status);
  H.ok(notOnTrip.status === 404, 'مستند مش تابع للنقلة ⇒ ٤٠٤', notOnTrip.status);
  H.ok(other.body === missing.body && missing.body === notOnTrip.body,
    'التلات ردود متطابقة حرفيًا (مفيش أوراكل)',
    other.body + ' | ' + missing.body + ' | ' + notOnTrip.body);
  H.ok(!/غير موجودة|ليست لك|ليس تابعًا/.test(other.body + missing.body + notOnTrip.body),
    'مفيش ولا رسالة من التلاتة القديمة في أي رد',
    other.body);
  H.ok(String(other.body).indexOf('الطلب غير متاح') !== -1, 'الرد الموحّد «الطلب غير متاح»', other.body);

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
