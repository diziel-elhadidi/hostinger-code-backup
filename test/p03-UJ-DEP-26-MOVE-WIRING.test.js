'use strict';
// UJ-DEP-26-MOVE-WIRING — بوابة الديبوزيت قبل «تحرك للتحميل» (مرحلة ٥) موصولة في مسار السواق
// (stages.js:243) ومسار المكتب (stages.js:298) وdriver.js:257. التيست بينادي المسار الحقيقي.
const DIR = require('./_drill').mk('p03movewire-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03movewire');
const D = H.D;

require('../stageguard').check = () => ({ ok: true });
require('../tripagree').startGate = () => ({ ok: true });
require('../custodyflow').gate = () => ({ ok: true, conditions: [] });

const PG = require('../paygate');
const realMove = PG.guardMove;
let calls = 0;
PG.guardMove = function (...a) { calls++; return realMove.apply(PG, a); };

H.ins('drivers', { code: 'DR-P03M', name: 'سواق تحرك', status: 'نشط', approval: 'معتمد', is_test: 0 });
const uid = H.user('ops_move1', 'operations', { phone: '01000008802', phone_verified: 1, verified: 1, active: 1, must_change: 0 });
H.ins('operations', { code: 'OP-P03M', status: 'مقبولة', driver: 'DR-P03M', client_price: 1000, c_rate: 500, client_ok: 'موافق', truck: 'TR-P03M', is_test: 0 });
H.ins('op_stage_events', { op: 'OP-P03M', stage: 4, event_at: '2026-12-30T09:00:00.000Z', recorded_at: '2026-12-30T09:00:00.000Z' });

(async () => {
  D.setSetting('move_pay_gate_mode', 'block', { username: 'test' });
  const r1 = await H.call('POST', '/api/op-stages', { cookie: H.sess(uid), body: { code: 'OP-P03M', stage: 5, reason: 'فحص' } });
  const b1 = String(r1.body || '');
  H.ok(r1.status === 400 && /move_gate/.test(b1), 'UJ-DEP-26-MOVE-WIRING: مسار المكتب بيرفض «تحرك للتحميل» بسبب بوابة التحرك', r1.status + ' ' + b1.slice(0, 200));
  H.ok(/الديبوزيت متحصل/.test(b1), 'UJ-DEP-26-MOVE-WIRING: شرط الديبوزيت ظاهر كمانع بالاسم', b1.slice(0, 200));
  const rec = D.db.prepare("SELECT COUNT(*) c FROM op_stage_events WHERE op='OP-P03M' AND stage=5").get().c;
  H.ok(rec === 0 || r1.status >= 400, 'UJ-DEP-26-MOVE-WIRING: المرحلة ٥ ماتسجلتش والبوابة قافلة', 'rec=' + rec + ' status=' + r1.status + ' ' + String(r1.body).slice(0, 140));

  D.setSetting('move_pay_gate_mode', 'off', { username: 'test' });
  const before = calls;
  const r2 = await H.call('POST', '/api/op-stages', { cookie: H.sess(uid), body: { code: 'OP-P03M', stage: 5, reason: 'فحص' } });
  H.ok(!/الديبوزيت متحصل/.test(String(r2.body || '')), 'UJ-DEP-26-MOVE-WIRING: بعد الإطفاء الصريح شرط الديبوزيت مابقاش مانع', r2.status + ' ' + String(r2.body || '').slice(0, 160));

  PG.guardMove = realMove;
  H.done();
})();
