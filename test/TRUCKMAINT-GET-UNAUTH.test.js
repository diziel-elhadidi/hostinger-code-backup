'use strict';
// TRUCKMAINT-GET-UNAUTH — بند: «truckmaint.js — مسار GET مفتوح من غير تسجيل دخول».
// المطلوب: قراءة حالة صيانة العربية من غير جلسة تترفض.
const N = require('./_named')('TRUCKMAINT-GET-UNAUTH');
const H = require('./_evharness').boot('maintunauth');
(async () => {
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'MU-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const r = await H.call('GET', '/api/truck-maint/' + encodeURIComponent(truck), {});
  N.ok(r.status !== 200, 'قراءة صيانة العربية من غير تسجيل دخول مش مسموحة', r.status + ' ' + String(r.body || '').slice(0, 160));
  N.ok(r.status === 401 || r.status === 403, 'الرد ٤٠١/٤٠٣ صريح مش ٥٠٠', String(r.status));
  N.done();
})();
