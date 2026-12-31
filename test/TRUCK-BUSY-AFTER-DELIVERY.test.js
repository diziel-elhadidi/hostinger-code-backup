'use strict';
// TRUCK-BUSY-AFTER-DELIVERY — بند: «عربية نقلتها «تم التسليم» لسه بترجّع «الشاحنة في عملية جارية أخرى»
// — مفيش إعادة استخدام للأسطول». المطلوب: بعد التسليم العربية تبقى متاحة لنقلة جديدة.
const N = require('./_named')('TRUCK-BUSY-AFTER-DELIVERY');
const H = require('./_evharness').boot('truckbusy');
(async () => {
  const ck = H.sess(H.user('qa-admin-tb', 'admin'));
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'TB-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق تي بي', phone: '01000003320', status: 'معتمد', approval: 'معتمد', is_test: 0 }, 'test'));
  H.D.setSetting('docs_gate_min_trucks', 0); H.D.setSetting('docs_gate_min_drivers', 0);
  const done = N.codeOf(H.D.insert('operations', { truck, driver, status: 'تم التسليم', start_date: '2026-12-10', delivery_date: '2026-12-15' }, 'test'));
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  try { d.prepare('UPDATE operations SET is_test=0 WHERE code=?').run(done); d.prepare('UPDATE trucks SET is_test=0 WHERE code=?').run(truck); d.prepare('UPDATE drivers SET is_test=0 WHERE code=?').run(driver); } finally { d.close(); }
  const r = await H.call('POST', '/api/operations', { cookie: ck, body: { truck, driver, client: 'CL-TB-1', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'رمل', tons: 30, start_date: '2026-12-31' } });
  const body = String(r.body || '');
  N.ok(!/عملية جارية أخرى/.test(body), 'الشاحنة مش بتتحسب «في عملية جارية» بعد ما نقلتها اتسلمت', r.status + ' ' + body.slice(0, 200));
  N.done();
})();
