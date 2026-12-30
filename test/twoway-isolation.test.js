'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/twoway-isolation.test.js — عزل قراءة الرحلة في التقييم في الاتجاهين (٢٢ ديسمبر ٢٠٢٦).
// قبل الإصلاح: /api/twoway/trip?code=<أي كود> كان بيرجّع حالة الرحلة واسم الطرف المقابل لأي عميل أو سواق
// حتى لو النقلة مش بتاعته (state بتحسب onTrip وما بتستخدمهاش للرفض).
// التشغيل: node test/twoway-isolation.test.js
const H = require('./_evharness').boot('twowayiso');

(async () => {
  H.ins('parties', { code: 'CL-1', name: 'عميل أول', type: 'عميل مباشر', phone: '01000000301', status: 'نشط' });
  H.ins('parties', { code: 'CL-2', name: 'عميل تاني', type: 'عميل مباشر', phone: '01000000302', status: 'نشط' });
  H.ins('drivers', { code: 'DR-1', name: 'سواق سري', phone: '01000000303', status: 'نشط', approval: 'معتمد' });
  H.ins('drivers', { code: 'DR-2', name: 'سواق تاني', phone: '01000000304', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-1', client: 'CL-1' });
  H.ins('offers', { code: 'OF-2', client: 'CL-2' });
  H.ins('operations', { code: 'OP-1', offer: 'OF-1', client: 'CL-1', driver: 'DR-1', status: 'تم التسليم', delivery_date: '2026-12-20', start_date: '2026-12-18' });
  H.ins('operations', { code: 'OP-2', offer: 'OF-2', client: 'CL-2', driver: 'DR-2', status: 'تم التسليم', delivery_date: '2026-12-20', start_date: '2026-12-18' });

  const uCL1 = H.user('cl1', 'portal', { party: 'CL-1' });
  const uCL2 = H.user('cl2', 'portal', { party: 'CL-2' });
  const uDR1 = H.user('dr1', 'driver', { party: 'DR-1', phone: '01000000303', phone_verified: 1 });
  const uDR2 = H.user('dr2', 'driver', { party: 'DR-2', phone: '01000000304', phone_verified: 1 });
  const cCL1 = H.sess(uCL1), cCL2 = H.sess(uCL2), cDR1 = H.sess(uDR1), cDR2 = H.sess(uDR2);

  // ١) عميل يقرا نقلة عميل تاني → مرفوض (مش ٢٠٠)
  const a = await H.call('GET', '/api/twoway/trip?code=OP-2', { cookie: cCL1 });
  H.ok('عميل ما يقراش نقلة عميل تاني', a.status !== 200, a.status);
  // ٢) وما يتسرّبش اسم السواق
  H.ok('السواق المسند على النقلة مش بيتسرّب لعميل برّه النقلة', !String(a.body || '').includes('DR-2') && !(a.json && a.json.ratee), a.body);

  // ٣) سواق يقرا نقلة سواق تاني → مرفوض
  const b = await H.call('GET', '/api/twoway/trip?code=OP-1', { cookie: cDR2 });
  H.ok('سواق ما يقراش نقلة سواق تاني', b.status !== 200, b.status);
  H.ok('العميل صاحب النقلة مش بيتسرّب لسواق برّه النقلة', !(b.json && b.json.ratee), b.body);

  // ٤) صاحب النقلة الحقيقي لسه بيشوف (متكسرش اللي شغال)
  const c = await H.call('GET', '/api/twoway/trip?code=OP-2', { cookie: cCL2 });
  H.ok('العميل صاحب النقلة بيشوف نقلته', c.status === 200, c.status + ' ' + String(c.body).slice(0, 120));
  H.ok('العميل صاحب النقلة بيشوف السواق المسند عليه', !!(c.json && c.json.ratee && String(c.json.ratee.code) === 'DR-2'), JSON.stringify(c.json && c.json.ratee));

  // ٥) السواق صاحب النقلة بيشوف
  const d = await H.call('GET', '/api/twoway/trip?code=OP-1', { cookie: cDR1 });
  H.ok('السواق صاحب النقلة بيشوف نقلته', d.status === 200, d.status);

  // ٦) كود مش موجود → ٤٠٤ زي ما هو
  const e = await H.call('GET', '/api/twoway/trip?code=OP-NOPE', { cookie: cCL1 });
  H.ok('كود مش موجود → ٤٠٤', e.status === 404, e.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
