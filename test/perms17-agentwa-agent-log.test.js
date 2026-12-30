'use strict';
// test/perms17-agentwa-agent-log.test.js — PERMS-17 · UJ-PRICE-11 (رسائل واتساب للوكلاء)
// العيب: canRead/canWrite مفيهمش وكيل — الوكيل مش شايف الرسايل اللي بتتبعتله.
// الإصلاح: الوكيل يقرا سجل رسايله هو وحالته بس، بفلتر طرفه (مايشوفش وكلاء تانيين)، ومايبعتش.
const H = require('./_perms17');
H.setOwners({});
const AW = require('../agentwa');

const AG1 = { id: 5, username: 'ag1', role: 'agent', party: 'AG-1' };
const AG2 = { id: 6, username: 'ag2', role: 'agent', party: 'AG-2' };
const STAFF = { id: 1, username: 's1', role: 'sales' };
const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };

(async () => {
  let r = await H.call(AW.route, H.ctx(['agent-wa', 'log'], 'GET', AG1));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'UJ-PRICE-11: الوكيل يقرا سجل رسايله → 200 (كان 403)', r.err && r.err.message);
  r = await H.call(AW.route, H.ctx(['agent-wa', 'state'], 'GET', AG1));
  H.ok(H.passed(r), 'الوكيل يقرا حالته → مفيش 403');
  r = await H.call(AW.route, H.ctx(['agent-wa'], 'GET', AG1, null, { party: 'AG-2' }));
  H.ok(!!r.err && r.err.status === 403, 'الوكيل مش قادر يفتح ملخص كل الوكلاء → 403', r.err && r.err.message);
  r = await H.call(AW.route, H.ctx(['agent-wa', 'agents'], 'GET', AG1));
  H.ok(!!r.err && r.err.status === 403, 'قايمة الوكلاء (دليل الستاف) مقفولة على الوكيل → 403');
  r = await H.call(AW.route, H.ctx(['agent-wa', 'send'], 'POST', AG1, { party_code: 'AG-2', body: 'x' }));
  H.ok(!!r.err && r.err.status === 403, 'الوكيل مايبعتش رسايل واتساب → 403');
  r = await H.call(AW.route, H.ctx(['agent-wa'], 'GET', STAFF));
  H.ok(H.passed(r), 'السيلز زي ما هو → 200');
  r = await H.call(AW.route, H.ctx(['agent-wa', 'log'], 'GET', DRIVER));
  H.ok(!!r.err && r.err.status === 403, 'السواق ممنوع من رسايل الوكلاء');
  H.done('PERMS17-AGENTWA');
})();
