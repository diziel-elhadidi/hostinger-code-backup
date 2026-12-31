'use strict';
// GPS-NUMBER-NOT-EDITABLE-BY-OPS — بند: «رقم الـGPS مش قابل للتعديل من مكتب التشغيل».
// المطلوب: المكتب يعدّله بسبب مكتوب، والتغيير يتسجل في التدقيق.
const N = require('./_named')('GPS-NUMBER-NOT-EDITABLE-BY-OPS');
const H = require('./_evharness').boot('gpsno');
(async () => {
  const ck = H.sess(H.user('qa-ops-gps', 'operations'));
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'GP-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', is_test: 0 }, 'test'));
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  try { d.prepare('UPDATE trucks SET is_test=0 WHERE code=?').run(truck); } finally { d.close(); }
  const r = await H.call('PUT', '/api/trucks/' + encodeURIComponent(truck), { cookie: ck, body: { gps_no: 'GPS-99887', reason: 'جهاز التتبع الجديد اتركب في الورشة' } });
  const row = H.D.db.prepare('SELECT gps_no FROM trucks WHERE code=?').get(truck) || {};
  N.ok(r.status === 200 && String(row.gps_no || '') === 'GPS-99887', 'المكتب بيعدّل رقم الـGPS بسبب مكتوب', r.status + ' ' + String(r.body || '').slice(0, 160) + ' stored=' + String(row.gps_no));
  const aud = H.D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='truck_gps_no'").get() || {};
  N.ok(Number(aud.n) > 0, 'التغيير اتسجل في التدقيق (truck_gps_no)', String(aud.n));
  N.done();
})();
