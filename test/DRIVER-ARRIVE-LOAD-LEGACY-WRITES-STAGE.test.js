'use strict';
// ============================================================================
// test/DRIVER-ARRIVE-LOAD-LEGACY-WRITES-STAGE.test.js — ٢ يناير ٢٠٢٧
//   STAGE-ARRIVE-LOAD-MISMATCH (الجزء السيرفر): الزرار اتشال من الشاشة، بس الـendpoint
//   `POST driver/arrive-load` لسه مكشوف (تطبيقات قديمة). كان بيكتب `load_arrived_at` بس من غير
//   ما يسجّل المرحلة ٧ ⇒ الشاشة تقول «تم» وstageguard يرفض «تم التحميل» بعدها.
//   التيست: على مسار الأحداث، المسار القديم بقى يسجّل المرحلة ٧ في op_stage_events، وردّه ٢٠٠،
//   ومفيش ازدواج لو اتسجل قبل كده. وعلى المسار القديم (مش أحداث) سلوكه زي ما هو.
//   التشغيل: node test/DRIVER-ARRIVE-LOAD-LEGACY-WRITES-STAGE.test.js
// ============================================================================
const H = require('./_evharness').boot('arrivelegacy');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };

H.ins('users', { id: 881, username: 'qa.al', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-AL' });
H.ins('drivers', { code: 'DRV-AL', name: 'سواق', user_id: 881, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-AL-1', driver: 'DRV-AL', status: 'جاري التنفيذ', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 1, approval: 'معتمد' });
H.ins('operations', { code: 'OP-AL-2', driver: 'DRV-AL', status: 'جاري التنفيذ', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 0, approval: 'معتمد' });
const CK = H.sess(881);
const st = (code) => H.db.prepare('SELECT stage FROM op_stage_events WHERE op=? ORDER BY id').all(code).map((r) => Number(r.stage));

(async () => {
  // (أ) على مسار الأحداث: بيسجّل ٧
  const r1 = await H.call('POST', '/api/driver/arrive-load', { cookie: CK, body: { code: 'OP-AL-1' } });
  t('١) الـendpoint القديم لسه بيرد ٢٠٠ (تطبيقات قديمة ماتقعش)', r1.status === 200, r1.json);
  t('٢) وبيسجّل المرحلة ٧ في op_stage_events على مسار الأحداث', st('OP-AL-1').includes(7), st('OP-AL-1'));
  t('٣) والرد بيقول إن المرحلة اتسجلت', (r1.json || {}).stage7 === true, r1.json);
  t('٤) ووقت الوصول اتكتب زي الأول', !!(r1.json || {}).load_arrived_at, r1.json);

  // (ب) مفيش ازدواج: نداء تاني
  const r2 = await H.call('POST', '/api/driver/arrive-load', { cookie: CK, body: { code: 'OP-AL-1' } });
  t('٥) نداء تاني مابيسجلش ٧ مرتين', st('OP-AL-1').filter((x) => x === 7).length === 1, st('OP-AL-1'));
  t('٦) والرد التاني already', (r2.json || {}).already === true, r2.json);

  // (ج) المسار القديم (مش أحداث) — سلوكه زي ما هو
  const r3 = await H.call('POST', '/api/driver/arrive-load', { cookie: CK, body: { code: 'OP-AL-2' } });
  t('٧) على نقلة مش على مسار الأحداث: ٢٠٠ ووقت الوصول بس', r3.status === 200 && !!(r3.json || {}).load_arrived_at && (r3.json || {}).stage7 !== true, r3.json);
  t('٨) ومفيش مرحلة ٧ متسجلة ليها', !st('OP-AL-2').includes(7), st('OP-AL-2'));

  console.log('\nDRIVER-ARRIVE-LOAD-LEGACY-WRITES-STAGE: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
