'use strict';
// ============================================================================
// CANCELLED-TRIP-NOT-FILTERED — أي حساب فلوس/عدّاد يستبعد الرحلات الملغاة
//   العيب: عدّاد نقلات العربية في licinput (شاشة قايمة الانتظار) كان بيعدّ الملغاة.
//   التيست: عربية عليها نقلة شغالة ونقلة ملغاة ← العدّاد لازم يقول ١.
//   الأب: ceb1a33b · الإصلاح: 539fecef
// ============================================================================
const H = require('./_evharness').boot('cancelled-trips');
const CODE = 'CANCELLED-TRIP-NOT-FILTERED';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  H.ins('trucks', { code: 'TR-C01', head_plate: 'TRK-C01', status: 'متاحة', type: 'قلاب', axles: 4, is_test: 0 });
  H.ins('operations', { code: 'OP-C01', offer: 'OF-C01', truck: 'TR-C01', status: 'تم التسليم', start_date: '2026-12-01', is_test: 0 });
  H.ins('operations', { code: 'OP-C02', offer: 'OF-C02', truck: 'TR-C01', status: 'ملغاة', start_date: '2026-12-02', is_test: 0 });
  H.ins('operations', { code: 'OP-C03', offer: 'OF-C03', truck: 'TR-C01', status: 'ملغي', start_date: '2026-12-03', is_test: 0 });
  const u = H.user('cancel_ops', 'operations');
  const cookie = H.sess(u);

  const r = await H.call('GET', '/api/trucks/license-queue', { cookie });
  ok(r.status === 200, 'شاشة قايمة الانتظار بترد 200', r.status + ' ' + String(r.body).slice(0, 160));
  const rows = (r.json && Array.isArray(r.json.rows)) ? r.json.rows : (Array.isArray(r.json) ? r.json : []);
  const row = rows.find((x) => x.code === 'TR-C01') || null;
  ok(!!row, 'العربية ظاهرة في القايمة', rows.length);
  ok(!!row && Number(row.trips) === 1, 'عدّاد النقلات = ١ (الملغاة والملغي مش بيتعدّوا)', row && row.trips);

  H.done(null, { pass, fail });
})();
