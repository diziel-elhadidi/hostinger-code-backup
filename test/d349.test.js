'use strict';
// 2026-12-19 (أمر main): بيانات التيست في دريل بالقاعدة (dz-test-* + .drill) — قبل كده كان
// DATA_DIR بيقع على <repo>/data ويتقبل باستثناء الـCI الواسع اللي اتشال.
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('d349-');
// بند ٣٤٩: إشعار «جهاز جديد» مش بيطلع للمالك على جهازه هو (نفس الشبكة) ولا وهو داخل من جهاز تاني وعنده جلسة سارية.
const path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const D = require('../db');
// نخلي مالك الحساب في الاختبار اسم صناعي — elhadidi عليه bypass في التيست
const bxPath = require.resolve('../backupx');
const realBx = require.cache[bxPath];
require.cache[bxPath] = { id: bxPath, filename: bxPath, loaded: true, exports: { ownerNames: () => ['tester'] } };
const DV = require('../devices');
const UID = 999999;
const did = (n) => String(n).repeat(32).slice(0, 32);
D.db.exec('BEGIN');
try {
  D.db.prepare("INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status,approved_by,approved_at,confirmed) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run(UID, did('a'), 'لينكس — Chrome', 'UA', '203.0.113.9', Date.now(), Date.now(), 'approved', 'tester', Date.now(), 1);
  const u = { id: UID, username: 'tester' };
  const a = DV.ownerGate(u, did('b'), 'Mozilla/5.0 (Linux) Chrome/120', '203.0.113.9', null, false);
  ok('same network as an approved device → no notify', !a || !a.notify, JSON.stringify(a));
  const b = DV.ownerGate(u, did('c'), 'Mozilla/5.0 (iPhone) Safari/604', '198.51.100.7', null, false);
  ok('new network, no live session → notify', !!(b && b.notify === true), JSON.stringify(b));
  let sessOk = true;
  try { D.db.prepare('INSERT INTO sessions(user_id,token,expires,did,ua,ip,created,last_seen) VALUES(?,?,?,?,?,?,?,?)').run(UID, 'tok-test-349', Date.now() + 86400e3, did('a'), 'UA', '203.0.113.9', Date.now(), Date.now()); } catch (e) { sessOk = false; }
  if (sessOk) {
    const c = DV.ownerGate(u, did('d'), 'Mozilla/5.0 (Linux) Firefox/120', '192.0.2.55', null, false);
    ok('new network but a live session exists → no notify', !!(c && c.notify === false), JSON.stringify(c));
  } else { ok('live-session case (sessions insert unavailable)', false, 'skipped'); }
  const e = DV.ownerGate({ id: UID, username: 'someone-else' }, did('e'), 'UA', '192.0.2.99', null, false);
  ok('non-owner is not gated at all', e === null, JSON.stringify(e));
} finally { D.db.exec('ROLLBACK'); if (realBx) require.cache[bxPath] = realBx; }
console.log('\n349: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
