'use strict';
// 2026-12-21 (قرار محمد عبر main): باب الاعتماد اتشال من مسار الدخول.
// العقد الجديد: ownerGate مابترجعش رفض أبدًا. الجهاز الجديد بيتسجل «معتمد» وبيوصل للمالك إشعار
// (معلومة مش تصريح). الإشعار لسه بيتحكم فيه DF-013: نفس الشبكة أو فيه جلسة سارية = مفيش إشعار.
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('d349-');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const D = require('../db');
const bxPath = require.resolve('../backupx');
const realBx = require.cache[bxPath];
require.cache[bxPath] = { id: bxPath, filename: bxPath, loaded: true, exports: { ownerNames: () => ['tester'] } };
const ntPath = require.resolve('../notify');
const realNt = require.cache[ntPath];
const sent = [];
require.cache[ntPath] = { id: ntPath, filename: ntPath, loaded: true, exports: {
  safe: (f) => { try { return f(); } catch (e) { return null; } },
  notify: (ids, o) => { sent.push({ ids: ids, o: o }); return true; },
} };
const DV = require('../devices');
const UID = 999999;
const did = (n) => String(n).repeat(32).slice(0, 32);
const rowOf = (d) => D.db.prepare('SELECT status, confirmed FROM registered_devices WHERE user_id=? AND did=?').get(UID, d);
D.db.exec('BEGIN');
try {
  D.db.prepare("INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status,approved_by,approved_at,confirmed) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run(UID, did('a'), 'لينكس - Chrome', 'Mozilla/5.0 (Linux) Chrome/120', '203.0.113.9', Date.now(), Date.now(), 'approved', 'tester', Date.now(), 1);
  const u = { id: UID, username: 'tester' };

  // ١) جهاز جديد من شبكة جديدة → مسموح، بيتسجل معتمد، وإشعار واحد
  const a = DV.ownerGate(u, did('b'), 'Mozilla/5.0 (Linux) Chrome/120', '198.51.100.7', '', false);
  ok('new device on a new network is allowed (no block)', a === null || a.ok === true, JSON.stringify(a));
  const rb = rowOf(did('b'));
  ok('new device registered as approved', !!rb && rb.status === 'approved', JSON.stringify(rb));
  ok('owner notified once about the new device', sent.length === 1, 'sent=' + sent.length);

  // ٢) نفس شبكة جهاز معتمد → مسموح، ومفيش إشعار جديد
  const b = DV.ownerGate(u, did('c'), 'Mozilla/5.0 (Linux) Chrome/120', '203.0.113.9', '', false);
  ok('same network as an approved device → allowed', b === null || b.ok === true, JSON.stringify(b));
  ok('no notification from the same network', sent.length === 1, 'sent=' + sent.length);

  // ٣) شبكة جديدة بس فيه جلسة سارية → مسموح، ومفيش إشعار
  let sessOk = true;
  try { D.db.prepare('INSERT INTO sessions(user_id,token,expires,did,ua,ip,created,last_seen) VALUES(?,?,?,?,?,?,?,?)').run(UID, 'tok-test-349', Date.now() + 86400e3, did('a'), 'UA', '203.0.113.9', Date.now(), Date.now()); } catch (e) { sessOk = false; }
  if (sessOk) {
    const c = DV.ownerGate(u, did('d'), 'Mozilla/5.0 (Linux) Firefox/120', '192.0.2.55', '', false);
    ok('new network with a live session → allowed, no notification', (c === null || c.ok === true) && sent.length === 1, 'sent=' + sent.length);
  } else { ok('live-session case (sessions insert unavailable)', false, 'skipped'); }

  // ٤) جهاز ملغي تسجيله دخل تاني → مسموح وبيرجع معتمد
  D.db.prepare("UPDATE registered_devices SET status='revoked' WHERE user_id=? AND did=?").run(UID, did('a'));
  const d2 = DV.ownerGate(u, did('a'), 'Mozilla/5.0 (Linux) Chrome/120', '203.0.113.9', '', false);
  const ra = rowOf(did('a'));
  ok('revoked device logs back in without a gate and becomes approved again', (d2 === null || d2.ok === true) && ra && ra.status === 'approved', JSON.stringify(ra));

  // ٥) مش مالك → مش بيتحكم عليه خالص
  const e = DV.ownerGate({ id: UID, username: 'someone-else' }, did('e'), 'UA', '192.0.2.99', '', false);
  ok('non-owner is not touched at all', e === null, JSON.stringify(e));
} finally {
  D.db.exec('ROLLBACK');
  if (realBx) require.cache[bxPath] = realBx;
  if (realNt) require.cache[ntPath] = realNt;
}
console.log('\n349: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
