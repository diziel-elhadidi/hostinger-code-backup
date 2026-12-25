'use strict';
// TRIP-08: كل مرحلة ليها توقيتها — المرحلة ٨ مابتستلفش ساعة المرحلة ١٠
const N = require('./_named')('TRIP-08');
const H = require('./_evharness').boot('named-trip08');
(async () => {
  H.ins('parties', { code: 'CD-T1', name: 'عميل', type: 'عميل مباشر', status: 'نشط' });
  H.ins('operations', { code: 'OP-T1', client: 'CD-T1', status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه' });
  H.D.bump && H.D.bump();
  const SG = N.req('stages');
  SG.rec('OP-T1', 5, { user: 'ops1', role: 'operations', event_at: '2026-12-20T05:00:00.000Z' });
  SG.rec('OP-T1', 10, { user: 'drv', role: 'driver', event_at: '2026-12-20T05:40:00.000Z' });
  const r = await H.call('GET', '/api/op-stages/OP-T1/timing', { cookie: H.sess(H.user('named_boss', 'admin')) });
  const st = r.json && r.json.stages ? (Array.isArray(r.json.stages) ? r.json.stages.find((x) => x.stage === 8) : r.json.stages[8]) : null;
  N.ok(r.status === 200 && st && !st.started_at, 'توقيت مستقل: المرحلة ٨ مالهاش ساعة لحد ما تتسجل', r.status + ' ' + (st ? JSON.stringify(st) : r.body.slice(0, 160)));
  N.done();
})();
