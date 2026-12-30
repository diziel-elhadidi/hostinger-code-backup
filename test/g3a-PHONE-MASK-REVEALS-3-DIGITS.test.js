'use strict';
// PHONE-MASK-REVEALS-3-DIGITS — portal/truck/:code بيرجّع phone_masked آخر ٣ أرقام، اللي بيكشف جزء
// من رقم السواق ويوهم إنه رقم كامل. المطلوب: قناع من غير أي جزء من الرقم.
const N = require('./_named')('PHONE-MASK-REVEALS-3-DIGITS');
const H = require('./_evharness').boot('g3a-phone');
(async () => {
  H.ins('parties', { code: 'CD-PH', name: 'عميل العربية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  H.ins('offers', { code: 'OF-PH', date: '2026-12-01', client: 'CD-PH', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('trucks', { code: 'TR-PH', head_plate: 'PH-123', type: 'تريلا', status: 'شغالة' });
  H.ins('drivers', { code: 'DR-PH', name: 'سواق التجربة', phone: '01012345678', status: 'نشط' });
  H.ins('operations', { code: 'OP-PH', offer: 'OF-PH', truck: 'TR-PH', driver: 'DR-PH', status: 'في الطريق', start_date: '2026-12-02', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('ph_client', 'portal', { party: 'CD-PH', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('GET', '/api/portal/truck/TR-PH', { cookie: ck });
  N.ok(r.status === 200, 'العربية بتتقرا من بوابة العميل', r.status + ' ' + r.body.slice(0, 160));
  const drv = r.json && r.json.assigned_driver;
  N.ok(!!drv && !!drv.name, 'اسم السواق ظاهر', JSON.stringify(drv));
  const masked = drv && drv.phone_masked;
  N.ok(!!masked, 'الرقم بيترجع مقنّع', masked);
  N.ok(!/\d{3}/.test(String(masked || '')), 'مفيش ٣ أرقام مكشوفة في القناع', masked);
  N.ok(!String(masked || '').includes('678'), 'آخر ٣ أرقام (678) مش ظاهرة', masked);
  N.done();
})();
