'use strict';
// UJ-LOAD-GATE-WIRE — بوابة الدفع قبل «تم التحميل» (٨) موصولة في مسار السواق (stages.js:247)
// ومسار المكتب (stages.js:301) وdriver.js:259. التيست بينادي المسار الحقيقي على سيرفر حقيقي
// وبيتأكد إن paygate.guard بتتنادى فعلاً وإن فشلها بيمنع تسجيل المرحلة.
const DIR = require('./_drill').mk('p03loadwire-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03loadwire');
const D = H.D;

// بوابات تانية على نفس المسار مش موضوع البند — بتتخطى عشان نوصل لبابة الدفع نفسها
require('../stageguard').check = () => ({ ok: true });
require('../bol').jointSigOk = () => ({ ok: true });
require('../tripagree').startGate = () => ({ ok: true });
require('../custodyflow').gate = () => ({ ok: true, conditions: [] });

const PG = require('../paygate');
const realGuard = PG.guard;
let calls = 0;
PG.guard = function (...a) { calls++; return realGuard.apply(PG, a); };

H.ins('drivers', { code: 'DR-P03G', name: 'سواق فحص', status: 'نشط', approval: 'معتمد', is_test: 0 });
const uid = H.user('drv_gate1', 'driver', { party: 'DR-P03G', phone: '01000008801', phone_verified: 1, verified: 1, active: 1, must_change: 0 });
H.ins('operations', { code: 'OP-P03G', status: 'جاري التنفيذ', driver: 'DR-P03G', client_price: 1000, c_rate: 500, client_ok: 'موافق', is_test: 0 });
H.ins('op_stage_events', { op: 'OP-P03G', stage: 7, event_at: '2026-12-30T10:00:00.000Z', recorded_at: '2026-12-30T10:00:00.000Z' });

(async () => {
  // (١) الوضع الافتراضي block — البوابة بتتنادى وتمنع
  const r1 = await H.call('POST', '/api/driver/stage', { cookie: H.sess(uid), body: { code: 'OP-P03G', stage: 8 } });
  H.ok(calls >= 1, 'UJ-LOAD-GATE-WIRE: paygate.guard بتتنادى فعلاً على مسار «تم التحميل»', 'calls=' + calls);
  H.ok(r1.status >= 400, 'UJ-LOAD-GATE-WIRE: البوابة بتمنع تسجيل «تم التحميل» في وضع block', r1.status + ' ' + String(r1.body).slice(0, 160));
  const rec1 = D.db.prepare("SELECT COUNT(*) c FROM op_stage_events WHERE op='OP-P03G' AND stage=8").get().c;
  H.ok(rec1 === 0, 'UJ-LOAD-GATE-WIRE: المرحلة ٨ ماتسجلتش والبوابة قافلة', String(rec1));

  // (٢) إطفاء صريح للبوابة — نفس النداء بيعدي (يعني المنع جه من البوابة مش من حاجة تانية)
  D.setSetting('load_pay_gate_mode', 'off', { username: 'test' });
  const callsBefore = calls;
  const r2 = await H.call('POST', '/api/driver/stage', { cookie: H.sess(uid), body: { code: 'OP-P03G', stage: 8 } });
  H.ok(calls > callsBefore, 'UJ-LOAD-GATE-WIRE: البوابة بتتنادى برضه لما تكون مطفية (مش شرط متشال)', 'calls=' + calls);
  const body2 = String(r2.body || '');
  H.ok(!/مفيش تحميل قبل الدفع/.test(body2), 'UJ-LOAD-GATE-WIRE: بعد الإطفاء الصريح مفيش رفض من بوابة الدفع', r2.status + ' ' + body2.slice(0, 160));
  H.ok(r2.status === 200 || /GATE_ORDER/.test(body2), 'UJ-LOAD-GATE-WIRE: النداء عدّى بوابة الدفع ووقف على البوابة اللي بعدها (ترتيب المراحل)', r2.status + ' ' + body2.slice(0, 160));

  PG.guard = realGuard;
  H.done();
})();
