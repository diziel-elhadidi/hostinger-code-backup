'use strict';
// test/perms17-workorder-owner.test.js — PERMS-17 · OUT-WO-01 (أوامر الشغل)
// العيب: offers.read = admin/executive/sales/operations/reviewer، فصاحب العربية مش شايف أمر شغله.
// الإصلاح: صاحب الأمر/الوكيل بيدخل البوابة، والفلترة على SC.seeCode (ملكية الأمر) زي ما هي.
const H = require('./_perms17');
H.setOwners({ 'OW-1': ['TR-1'] });
const WO = require('../workorder');

const OWNER1 = { id: 2, username: 'ow1', role: 'portal', party: 'OW-1' };
const AGENT = { id: 5, username: 'ag1', role: 'agent', party: 'AG-1' };
const STAFF = { id: 1, username: 'sales1', role: 'sales' };
const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };

(async () => {
  let r = await H.call(WO.route, H.ctx(['workorders'], 'GET', OWNER1));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'OUT-WO-01: صاحب العربية يقرا قايمة أوامر الشغل → 200', r.err && r.err.message);
  r = await H.call(WO.route, H.ctx(['workorders'], 'GET', AGENT));
  H.ok(H.passed(r), 'الوكيل يقرا القايمة → مفيش 403', r.err && r.err.message);
  r = await H.call(WO.route, H.ctx(['workorders', 'WO-1'], 'GET', OWNER1));
  H.ok(H.passed(r), 'صاحب العربية يفتح أمر شغل واحد → مفيش 403', r.err && r.err.message);
  r = await H.call(WO.route, H.ctx(['workorders'], 'GET', STAFF));
  H.ok(H.passed(r), 'السيلز زي ما هو → 200');
  r = await H.call(WO.route, H.ctx(['workorders'], 'GET', DRIVER));
  H.ok(!!r.err && r.err.status === 403, 'السواق ممنوع من أوامر الشغل', r.err && r.err.message);
  H.done('PERMS17-WORKORDER');
})();
