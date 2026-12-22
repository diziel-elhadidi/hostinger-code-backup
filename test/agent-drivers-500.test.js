'use strict';
// test/agent-drivers-500.test.js — قايمة سائقين الوكيل (GET /api/agent/drivers) كانت 500 دايمًا:
// نص الـSQL فيه ' + D.noTest(...) + ' حرفي جوه backtick بدل ${...}، فالاستعلام بيوصل للسيرفر غلط.
// التشغيل: node test/agent-drivers-500.test.js
const H = require('./_evharness').boot('agdrv500');

(async () => {
  const AG = 'AG-500';
  H.ins('agents', { code: AG, name: 'وكيل القايمة', status: 'نشط', trip_pct: 2, reg_fee: 500 });
  const uid = H.user('qa-agent-500', 'agent', { party: AG });
  H.db.prepare('UPDATE agents SET user_id=? WHERE code=?').run(uid, AG);
  H.ins('drivers', { code: 'DR-500', name: 'سواق القايمة', phone: '01000000500', status: 'نشط', approval: 'معتمد', agent: AG });
  const ck = H.sess(uid);

  const r = await H.call('GET', '/api/agent/drivers', { cookie: ck });
  H.ok('GET agent/drivers بيرد 200 مش 500', r.status === 200, r.status + ' ' + String(r.body).slice(0, 200));
  const rows = ((r.json || {}).drivers || []);
  H.ok('القايمة فيها سائق الوكيل', rows.length === 1 && rows[0].code === 'DR-500', JSON.stringify(rows).slice(0, 200));

  H.done();
})().catch((e) => { console.log('FAIL crash: ' + (e && e.stack || e)); process.exit(1); });
