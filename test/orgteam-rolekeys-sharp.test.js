'use strict';
// ORGTEAM-ROLEKEYS — جدول الدور←المفاتيح بالحرف، والمنع الافتراضي عند أي شك.
//   node test/orgteam-rolekeys-sharp.test.js
process.env.NODE_ENV = 'test';
const OT = require('../orgteam');
const PR = require('../partyroles');
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
const KEYS = ['request', 'approve_shipment', 'accountant', 'finance_read', 'accounts'];
const keysOf = (u) => KEYS.filter((k) => OT.permsOf(u)[k] === true).sort();
const eq = (a, b) => JSON.stringify(a.slice().sort()) === JSON.stringify(b.slice().sort());
const EXPECT = {
  operations: ['request', 'approve_shipment', 'finance_read'],
  ops_mgr: ['request', 'approve_shipment', 'finance_read'],
  fleet_mgr: ['request', 'approve_shipment', 'finance_read'],
  accountant: ['accountant', 'finance_read', 'accounts'],
  acc_mgr: ['accountant', 'finance_read', 'accounts'],
  reviewer: ['finance_read', 'accounts'],
  sales: ['request', 'accounts'],
  sales_mgr: ['request', 'accounts'],
  data: ['finance_read', 'accounts'],
  applicant: ['request'],
  client: ['request', 'accounts'],
  driver: [],
  seed: [],
};
for (const role of Object.keys(EXPECT)) ok(eq(keysOf({ role }), EXPECT[role]), 'دور ' + role + ' ← مفاتيحه بالحرف', keysOf({ role }));
for (const role of ['admin', 'executive', 'agent']) ok(keysOf({ role }).length === 5, 'دور ' + role + ' ← كل المفاتيح');
ok(keysOf({ role: 'role-not-in-table' }).length === 0, 'دور مش معروف = صفر مفاتيح (المنع افتراضي)');
ok(keysOf({ role: 'portal' }).length === 0, 'حساب بوابة بلا طرف = صفر مفاتيح');
ok(keysOf({ role: 'owner' }).length === 5, 'صاحب الحساب = كل حاجة');
ok(OT.permsOf({ role: 'driver', perms: JSON.stringify({ accounts: true, accountant: true }) }).accounts === false, 'users.perms المخزّنة مابتوسّعش فوق الدور');
ok(PR.roleHas('driver', 'accounts') === false, 'partyroles.roleHas(driver,accounts) = false');
ok(PR.roleHas('client', 'accounts') === true, 'partyroles.roleHas(client,accounts) = true (مفيش انحدار)');
ok(PR.roleHas('driver', 'request') === false, 'roleHas(driver,request) = false');
// المنع بيبان على البوابة نفسها، مش في الجدول بس
let threw = null; try { OT.need({ role: 'driver' }, 'accounts'); } catch (e) { threw = e; }
ok(!!threw && threw.status === 403, 'need(driver, accounts) بيرمي ٤٠٣');
ok(OT.need({ role: 'accountant' }, 'accounts') === true, 'need(accountant, accounts) بيعدي');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
