'use strict';
// TRIP-OPS-NO-TRUCKS — بند: «مكتب التشغيل شايف النقلة ومش شايف عربيتها: scope.js:94 بتخفي العربيات
// عن المكتب إلا لو t.ops_emp === emp(u) بينما النقلات بتظهر لأي مكتب لو !o.ops_emp».
// المطلوب: المكتب اللي شايف النقلة يشوف عربيتها كمان.
const N = require('./_named')('TRIP-OPS-NO-TRUCKS');
const H = require('./_evharness').boot('opstruck');
(async () => {
  const _raw = (sql, v) => { const { DatabaseSync } = require('node:sqlite'); const p = require('node:path').join(process.env.DATA_DIR, 'app.db'); const d = new DatabaseSync(p); try { d.prepare(sql).run(v); } finally { d.close(); } };
  const live = (t, c) => _raw('UPDATE "' + t + '" SET is_test=0 WHERE code=?', c);
  const ck = H.sess(H.user('qa-ops-tr', 'operations'));
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'OT-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق أو تي', phone: '01000003311', status: 'معتمد', approval: 'معتمد', is_test: 0 }, 'test'));
  const op = N.codeOf(H.D.insert('operations', { truck, driver, status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'test'));
  live('operations', op); live('trucks', truck); live('drivers', driver);
  const trips = await H.call('GET', '/api/operations?limit=200', { cookie: ck });
  const seesTrip = JSON.stringify(trips.json || trips.body || '').includes(op);
  N.ok(seesTrip, 'قبل الفحص: المكتب شايف النقلة', trips.status);
  const tr = await H.call('GET', '/api/trucks?limit=500', { cookie: ck });
  const seesTruck = JSON.stringify(tr.json || tr.body || '').includes(truck);
  N.ok(seesTruck, 'المكتب شايف عربية النقلة اللي بيشوفها', tr.status + ' ' + String(tr.body || '').slice(0, 160));
  N.done();
})();
