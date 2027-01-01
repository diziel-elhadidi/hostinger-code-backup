'use strict';
// test/perms17-roadexp-driver-trip.test.js — PERMS-17 · UJ-DRIVER-12 (مصروفات الطريق)
// العيب: كشف مصاريف النقلة للتشغيل والحسابات بس — السواق بيسجّل المصروف ومش شايفه.
// الإصلاح: سواق النقلة نفسه يقرا كشف مصاريف نقلته؛ أي سواق تاني 403.
const H = require('./_perms17');
H.setOwners({});
const RE = require('../roadexp');

const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };
const OTHER = { id: 7, username: 'dr7', role: 'driver', party: 'DR-7' };
const STAFF = { id: 1, username: 'op1', role: 'operations' };

H.mem.prepare("INSERT OR REPLACE INTO operations(code,truck,driver,status) VALUES('OP-1','TR-1','DR-9','في الطريق')").run();

(async () => {
  let r = await H.call(RE.route, H.ctx(['operations', 'OP-1', 'expenses'], 'GET', DRIVER));
  H.ok(H.passed(r), 'UJ-DRIVER-12: سواق النقلة يقرا مصاريف نقلته → مفيش 403 (كان 403)', r.err && r.err.message);
  r = await H.call(RE.route, H.ctx(['operations', 'OP-1', 'expenses'], 'GET', OTHER));
  H.ok(!!r.err && r.err.status === 403, 'سواق تاني على نفس النقلة → 403', r.err && r.err.message);
  r = await H.call(RE.route, H.ctx(['operations', 'OP-1', 'expenses'], 'GET', STAFF));
  H.ok(H.passed(r), 'التشغيل زي ما هو → مفيش 403');
  r = await H.call(RE.route, H.ctx(['operations', 'OP-1', 'expenses'], 'GET', null));
  H.ok(!!r.err && r.err.status === 403, 'بدون تسجيل دخول → 403');
  H.done('PERMS17-ROADEXP');
})();
