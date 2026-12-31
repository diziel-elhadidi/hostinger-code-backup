'use strict';
// test/perms17-workshop-quotes-owner.test.js — PERMS-17 · UJ-MT-05 · UJ-NOTIF-09 (عروض الورش)
// العيب: READ/WRITE مفيهمش صاحب العربية، فإشعار عرض الورشة وشاشتها بيقفلوا عليه.
// الإصلاح: صاحب العربية يقرا عروض عربيته ويفتح طلب عليها؛ اختيار العرض يفضل للتشغيل.
const H = require('./_perms17');
H.setOwners({ 'OW-1': ['TR-1'] });
const WQ = require('../workshopquotes');
H.mem.prepare("INSERT OR REPLACE INTO trucks(code,supplier,owner1,owner2) VALUES('TR-1','OW-1','OW-1',NULL)").run();

const OWNER1 = { id: 2, username: 'ow1', role: 'portal', party: 'OW-1' };
const STAFF = { id: 1, username: 'op1', role: 'operations' };
const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };

(async () => {
  let r = await H.call(WQ.route, H.ctx(['workshop-quotes'], 'GET', OWNER1));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'UJ-MT-05: صاحب العربية يقرا عروض ورشه → 200', r.err && r.err.message);
  r = await H.call(WQ.route, H.ctx(['workshop-quotes'], 'POST', OWNER1, { truck: 'TR-1', description: 'تيل فرامل', workshops: ['W-1'] }));
  H.ok(H.passed(r), 'صاحب العربية يفتح طلب عروض على عربيته → مفيش 403', r.err && r.err.message);
  r = await H.call(WQ.route, H.ctx(['workshop-quotes'], 'POST', OWNER1, { truck: 'TR-9' }));
  H.ok(!!r.err && r.err.status === 403, 'طلب عروض على عربية مش بتاعته → 403');
  r = await H.call(WQ.route, H.ctx(['workshop-quotes', 'WQ-1', 'select'], 'POST', OWNER1, {}));
  H.ok(!!r.err && r.err.status === 403, 'UJ-MT-05: اختيار عرض الورشة يفضل للتشغيل', r.err && r.err.message);
  r = await H.call(WQ.route, H.ctx(['workshop-quotes'], 'GET', STAFF));
  H.ok(H.passed(r), 'التشغيل زي ما هو → 200');
  r = await H.call(WQ.route, H.ctx(['workshop-quotes'], 'GET', DRIVER));
  H.ok(!!r.err && r.err.status === 403, 'السواق ممنوع من عروض الورش');
  H.done('PERMS17-WORKSHOP-QUOTES');
})();
