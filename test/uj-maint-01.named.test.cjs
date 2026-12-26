'use strict';
// ============================================================================
// UJ-MAINT-01 — شاشة صيانة العربية ماترميش 500
//   العيب: كل نداء /api/truck-maint كان بيرمي 500 («res is not defined» في truckmaint.js).
//   المطلوب (الشيت): الراوت يرد 200 على القراءة، والخطأ يرجع 400 مفهوم — مفيش 500.
//   التيست بيشغّل السيرفر الحقيقي (test/_evharness.js) وينادي الراوت زي الشاشة.
//   الأب: 07b10146^ · الإصلاح: 07b10146
// ============================================================================
const H = require('./_evharness').boot('uj-maint-01');
const CODE = 'UJ-MAINT-01';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  H.ins('trucks', { code: 'TR-M01', head_plate: 'TRK-M01', status: 'متاحة', is_test: 0 });
  H.ins('operations', { code: 'OP-M01', offer: 'OF-M01', truck: 'TR-M01', status: 'تم التسليم', start_date: '2026-12-01', delivery_date: '2026-12-05', odo_start: 100000, odo_end: 121000, is_test: 0 });
  const u = H.user('maint01_ops', 'operations');
  const cookie = H.sess(u);

  let r = await H.call('GET', '/api/truck-maint', { cookie });
  ok(r.status === 200, 'نداء شاشة الصيانة بيرد 200 (مش 500)', r.status + ' ' + String(r.body).slice(0, 160));
  ok(!/res is not defined/.test(String(r.body)), 'مفيش «res is not defined» في الرد', String(r.body).slice(0, 160));
  ok(!!(r.json && r.json.intervals && Object.keys(r.json.intervals).length), 'الرد فيه دوريات الصيانة', r.json && r.json.intervals);

  r = await H.call('GET', '/api/truck-maint/TR-M01', { cookie });
  ok(r.status === 200, 'حالة عربية واحدة بترد 200', r.status + ' ' + String(r.body).slice(0, 160));
  ok(!!(r.json && r.json.truck === 'TR-M01'), 'الرد لكود العربية المطلوبة', r.json && r.json.truck);
  ok(!!(r.json && r.json.odo_km === 121000), 'العداد جاي من آخر نقلة (121000)', r.json && r.json.odo_km);

  r = await H.call('POST', '/api/truck-maint', { cookie, body: {} });
  ok(r.status === 400, 'تسجيل صيانة من غير بيانات = 400 مفهوم مش 500', r.status + ' ' + String(r.body).slice(0, 160));

  H.done(null, { pass, fail });
})();
