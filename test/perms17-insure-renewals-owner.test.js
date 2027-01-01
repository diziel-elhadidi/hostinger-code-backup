'use strict';
// test/perms17-insure-renewals-owner.test.js — PERMS-17 · UJ-IN-05 (تجديد تلقائي للتأمين)
// العيب: canRead = admin/executive/operations/accountant/fin_mgr — المالك مش جوّاها، وcanWrite بيقبل isOwner.
//   يعني المالك بيأكد التجديد ومش قادر يقرا قايمة التجديدات (ومش شايف تنبيهات عربيته).
// الإصلاح: المالك/الوكيل يدخل القراءة، والصفوف تتقفل على عربيته هو.
const H = require('./_perms17');
H.setOwners({ 'OW-1': ['TR-1'], 'OW-2': ['TR-2'] });
const INS = require('../insure');

const OWNER1 = { id: 2, username: 'ow1', role: 'portal', party: 'OW-1' };
const OWNER2 = { id: 3, username: 'ow2', role: 'portal', party: 'OW-2' };
const STAFF = { id: 1, username: 'acc1', role: 'accountant' };
const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };

(async () => {
  let r = await H.call(INS.route, H.ctx(['insure-renewals'], 'GET', OWNER1));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'UJ-IN-05: صاحب العربية يقرا تجديدات التأمين → 200 (كان 403)', r.err && r.err.message);
  H.ok(r.sent && Array.isArray(r.sent.b.rows), 'الرد فيه rows (مش 403)');
  r = await H.call(INS.route, H.ctx(['insure-renewals'], 'GET', OWNER2));
  H.ok(H.passed(r), 'صاحب عربية تانية يقرا القايمة (مفلترة على عربيته) → 200');
  r = await H.call(INS.route, H.ctx(['insure-renewals', 'due'], 'GET', OWNER1));
  H.ok(H.passed(r), 'قايمة المستحق للمالك → مفيش 403');
  r = await H.call(INS.route, H.ctx(['insure-renewals'], 'GET', STAFF));
  H.ok(H.passed(r), 'المحاسب زي ما هو → 200');
  r = await H.call(INS.route, H.ctx(['insure-renewals'], 'GET', DRIVER));
  H.ok(!!r.err && r.err.status === 403, 'السواق ممنوع من تجديدات التأمين', r.err && r.err.message);
  r = await H.call(INS.route, H.ctx(['insure-renewals'], 'GET', null));
  H.ok(!!r.err && r.err.status === 403, 'بدون تسجيل دخول → 403');
  H.done('PERMS17-INSURE-RENEWALS');
})();
