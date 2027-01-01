'use strict';
// test/perms17-agentwa-agent-log.test.js — PERMS-17 · UJ-PRICE-11 (رسائل واتساب للوكلاء)
// إثبات حي على برود (٣٠ ديسمبر ٢٠٢٦): كل حسابات الوكلاء الحقيقية role='portal' (CD-025 · 01000000777)،
//   والدور 'agent' مش موجود في الواقع — فالحارس لازم يتعرف على الوكيل من صف في agents، زي server.js:2698.
// الإصلاح: الوكيل (portal + صف agents) يقرا سجل رسايله وحالته بس، بفلتر طرفه؛ المالك والعميل 403؛ ومايبعتش.
const H = require('./_perms17');
H.setOwners({});
const AW = require('../agentwa');

const AG_REAL = { id: 5, username: 'cd025', role: 'portal', party: 'CD-025' };   // الشكل الحقيقي على برود
const AG_LEGACY = { id: 6, username: 'ag2', role: 'agent', party: 'AG-2' };     // الدور القديم (لو اتوجد)
const OWNER = { id: 2, username: 'ow1', role: 'portal', party: 'OW-1' };
const CLIENT = { id: 3, username: 'cl1', role: 'portal', party: 'CL-1' };
const STAFF = { id: 1, username: 's1', role: 'sales' };
const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };

H.setAgents([{ code: 'AG-1', own_party: 'CD-025', user_id: 5, status: 'نشط' }, { code: 'AG-2', own_party: 'AG-2', user_id: 6, status: 'نشط' }]);
H.mem.prepare("INSERT OR REPLACE INTO parties(code,name,type,status) VALUES('CD-025','وكيل القاهرة','مورد','نشط')").run();
H.mem.prepare("INSERT OR REPLACE INTO parties(code,name,type,status) VALUES('OW-1','مالك','مالك فرد','نشط')").run();

(async () => {
  let r = await H.call(AW.route, H.ctx(['agent-wa', 'log'], 'GET', AG_REAL));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'UJ-PRICE-11: حساب الوكيل الحقيقي (portal + صف agents · CD-025) يقرا سجل رسايله → 200 (كان 403)', r.err && r.err.message);
  r = await H.call(AW.route, H.ctx(['agent-wa', 'state'], 'GET', AG_REAL));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'CD-025 يقرا حالته → 200', r.err && r.err.message);
  r = await H.call(AW.route, H.ctx(['agent-wa', 'log'], 'GET', AG_REAL, null, { party: 'OW-1' }));
  H.ok(H.passed(r), 'الفلتر بيتم تجاهله: الوكيل بيشوف طرفه هو بس', r.err && r.err.message);

  r = await H.call(AW.route, H.ctx(['agent-wa'], 'GET', AG_REAL));
  H.ok(!!r.err && r.err.status === 403, 'CD-025 مش قادر يفتح ملخص كل الوكلاء → 403', r.err && r.err.message);
  r = await H.call(AW.route, H.ctx(['agent-wa', 'agents'], 'GET', AG_REAL));
  H.ok(!!r.err && r.err.status === 403, 'قايمة الوكلاء (دليل الستاف) مقفولة على الوكيل → 403');
  r = await H.call(AW.route, H.ctx(['agent-wa', 'send'], 'POST', AG_REAL, { party_code: 'OW-1', body: 'x' }));
  H.ok(!!r.err && r.err.status === 403, 'الوكيل مايبعتش رسايل واتساب → 403');

  r = await H.call(AW.route, H.ctx(['agent-wa', 'log'], 'GET', OWNER));
  H.ok(!!r.err && r.err.status === 403, 'المالك (portal من غير صف agents) لسه 403', r.err && r.err.message);
  r = await H.call(AW.route, H.ctx(['agent-wa', 'log'], 'GET', CLIENT));
  H.ok(!!r.err && r.err.status === 403, 'العميل لسه 403', r.err && r.err.message);
  r = await H.call(AW.route, H.ctx(['agent-wa', 'log'], 'GET', AG_LEGACY));
  H.ok(H.passed(r), 'الدور القديم agent لسه شغال (توافق)');
  r = await H.call(AW.route, H.ctx(['agent-wa'], 'GET', STAFF));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'السيلز زي ما هو → 200');
  r = await H.call(AW.route, H.ctx(['agent-wa', 'log'], 'GET', DRIVER));
  H.ok(!!r.err && r.err.status === 403, 'السواق ممنوع من رسايل الوكلاء');
  H.done('PERMS17-AGENTWA');
})();
