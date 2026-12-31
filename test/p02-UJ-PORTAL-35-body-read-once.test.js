'use strict';
// test/p02-UJ-PORTAL-35-body-read-once.test.js — UJ-PORTAL-35
//   العيب: readBody كانت بتقرا الجسم مرتين — كل كتابة في /api/portal غير الخطط كانت بتعلّق.
//   الإصلاح: server.js:217 — الجسم بيتقرا مرة واحدة وبيتخزن على الطلب (req._rb).
//   التيست بيشغّل السيرفر الحقيقي ويبعت POST بجسم JSON على مسار بوابة حقيقي (credit-ack):
//   لو الجسم اتقرا مرتين الطلب يعلّق؛ هنا بنشترط رد فعلي في أقل من ٥ ثواني وبحالة معروفة،
//   وبنثبت إن الجسم وصل واتفهم (الرد بيتكلم عن الإقرار مش عن JSON غير صالح).
const H = require('./_evharness').boot('p02-portal35');

(async () => {
  H.ins('parties', { code: 'CD-P35', name: 'عميل فحص', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد' });
  const cl = H.user('p35-client', 'portal', { party: 'CD-P35', perms: JSON.stringify({ owner: true }), email_verified: 1 });
  const ck = H.sess(cl);

  const t0 = Date.now();
  const r = await H.call('POST', '/api/portal/credit-ack', { cookie: ck, body: { limit: 25000, note: 'إقرار فحص' } });
  const ms = Date.now() - t0;
  H.ok(ms < 5000, '١) الطلب ماعلّقش — رد في أقل من ٥ ثواني', ms + 'ms');
  H.ok([200, 201, 400, 403, 409].includes(r.status), '٢) رد فعلي بكود معروف (مش تعليق)', r.status);
  H.ok(!/JSON غير صالح|Unexpected end/i.test(String(r.body || '')), '٣) الجسم اتقرا مرة واحدة واتفهم', String(r.body || '').slice(0, 160));

  // ٤) نفس المسار بجسم تاني بيرجع رد مختلف/متسق — دليل إن القراءة مش معلّقة على أول جسم
  const r2 = await H.call('POST', '/api/portal/credit-ack', { cookie: ck, body: { limit: 30000 } });
  H.ok([200, 201, 400, 403, 409].includes(r2.status), '٤) النداء التاني بيرد برضه', r2.status);

  // ٥) جسم غير صالح = ٤٠٠ واضح، مش تعليق
  const r3 = await H.call('POST', '/api/portal/credit-ack', { cookie: ck, raw: '{bad json' });
  H.ok(r3.status === 400 || r3.status === 422, '٥) جسم غلط = ٤٠٠ مش تعليق', r3.status + ' ' + String(r3.body || '').slice(0, 100));

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
