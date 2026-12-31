'use strict';
// ITEM: DRIVER-ACTIVE-WITHOUT-IDENTITY
// ============================================================================
// test/DRIVER-ACTIVE-WITHOUT-IDENTITY.test.cjs — ٣١ ديسمبر ٢٠٢٦
//   العيب: PUT /api/drivers/<code> {status:'نشط'} كان بيرد ٢٠٠ وينشّط سواق من غير
//   رقم قومي ولا رخصة سارية.
//   المطلوب: بوابة تمنع التفعيل من غير هوية + رسالة واضحة، والتفعيل يعدّي لما البيانات كاملة.
//   الفحص على السيرفر الحقيقي (HTTP + قاعدة حقيقية).
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DRIVER-ACTIVE-WITHOUT-IDENTITY.test.cjs
// ============================================================================
const H = require('./_evharness').boot('drv_identity');

const FUT = '2030-12-31', PAST = '2020-01-01';

(async () => {
  const admin = H.user('qa.adminDID', 'admin');
  const ck = H.sess(admin);
  H.ins('drivers', { code: 'DRV-NID-1', driver_code: 'DRV-NID-1', name: 'سواق بلا هوية', phone: '01000001001', status: 'موقوف' });
  H.ins('drivers', { code: 'DRV-NID-2', driver_code: 'DRV-NID-2', name: 'سواق كامل', phone: '01000001002', status: 'موقوف', national_id: '29501011234567', license_exp: FUT, license_no: '777' });
  H.ins('drivers', { code: 'DRV-NID-3', driver_code: 'DRV-NID-3', name: 'سواق رخصة منتهية', phone: '01000001003', status: 'موقوف', national_id: '29501011234568', license_exp: PAST, license_no: '778' });

  // ١) من غير هوية ⇒ مرفوض + رسالة واضحة + ما اتنشّطش
  const r1 = await H.call('PUT', '/api/drivers/DRV-NID-1', { cookie: ck, body: { status: 'نشط' } });
  const msg1 = String((r1.json && r1.json.error) || r1.body || '');
  H.ok(r1.status === 400, '١) تفعيل سواق من غير رقم قومي ولا رخصة مرفوض ٤٠٠', r1.status);
  H.ok(/رقم قومي|هوية|رخصة/.test(msg1), '٢) الرسالة بتقول الناقص بالعربي', msg1.slice(0, 120));
  const d1 = H.db.prepare('SELECT status FROM drivers WHERE code=?').get('DRV-NID-1') || {};
  H.ok(String(d1.status || '') !== 'نشط', '٣) السواق ما اتنشّطش في القاعدة', d1.status);

  // ٢) رقم قومي بس من غير رخصة ⇒ مرفوض
  const r2 = await H.call('PUT', '/api/drivers/DRV-NID-1', { cookie: ck, body: { status: 'نشط', national_id: '29501011234569' } });
  H.ok(r2.status === 400, '٤) رقم قومي من غير رخصة سارية مرفوض', r2.status);

  // ٣) رخصة منتهية ⇒ مرفوض
  const r3 = await H.call('PUT', '/api/drivers/DRV-NID-3', { cookie: ck, body: { status: 'نشط' } });
  H.ok(r3.status === 400, '٥) رخصة منتهية مرفوضة', r3.status);

  // ٤) هوية كاملة ⇒ التفعيل بيعدّي
  const r4 = await H.call('PUT', '/api/drivers/DRV-NID-2', { cookie: ck, body: { status: 'نشط' } });
  const d4 = H.db.prepare('SELECT status FROM drivers WHERE code=?').get('DRV-NID-2') || {};
  H.ok(r4.status === 200 || r4.status === 201, '٦) سواق برقم قومي ورخصة سارية بيتفعّل', r4.status + ' ' + String(r4.body).slice(0, 100));
  H.ok(String(d4.status || '') === 'نشط', '٧) الحالة في القاعدة بقت «نشط»', d4.status);

  // ٥) تعديل بيانات سواق نشط أصلاً من غير ما يلمس الهوية مايتقفلش
  const r5 = await H.call('PUT', '/api/drivers/DRV-NID-2', { cookie: ck, body: { notes: 'ملاحظة' } });
  H.ok(r5.status === 200 || r5.status === 201, '٨) تعديل بسيط على سواق نشط لسه شغال', r5.status);

  H.done();
})();
