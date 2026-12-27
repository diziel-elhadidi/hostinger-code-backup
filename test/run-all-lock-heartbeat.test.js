'use strict';
// test/run-all-lock-heartbeat.test.js — قفل الرانر: السرقة تقيس سكون مش عمر، وصاحب الـpid لازم يكون رانر.
const H = (() => { let ok = 0, bad = 0; return {
  ok(c, m, d) { if (c) { ok++; console.log('  OK ' + m); } else { bad++; console.log('  BAD ' + m + (d ? ' -- ' + JSON.stringify(d) : '')); } },
  done() { console.log('\nRESULT: ' + ok + ' ok / ' + bad + ' bad'); console.log('COUNTER ok=' + ok + ' bad=' + bad); process.exit(bad ? 1 : 0); } }; })();

process.env.RUN_ALL_EXPORT_ONLY = '1';
const RA = require('./run-all.js');
const now = Date.now();
const MIN = 60000;
const me = process.pid;

H.ok(typeof RA.lockVerdict === 'function', 'lockVerdict exported', typeof RA.lockVerdict);
H.ok(RA.LOCK_STALE_MIN === 60, 'lock idle threshold is 60 min', RA.LOCK_STALE_MIN);
H.ok(RA.lockIsRunner(me) === true, 'this test process counts as a runner', RA.lockIsRunner(me));
H.ok(RA.lockIsRunner(1) === false, 'pid 1 is not a runner', RA.lockIsRunner(1));

let v = RA.lockVerdict({ pid: me, started_ms: now - 90 * MIN, heartbeat_ms: now - 1 * MIN }, now);
H.ok(v.stale === false && v.why === 'active', 'age 90m + idle 1m => lock still alive', v);
v = RA.lockVerdict({ pid: me, started_ms: now - 90 * MIN, heartbeat_ms: now - 61 * MIN }, now);
H.ok(v.stale === true && v.why === 'idle', 'idle 61m => lock stolen', v);
v = RA.lockVerdict({ pid: me, started_ms: now - 61 * MIN }, now);
H.ok(v.stale === true && v.why === 'idle', 'no heartbeat: idle measured from started_ms', v);
v = RA.lockVerdict({ pid: 1, started_ms: now - 1 * MIN, heartbeat_ms: now - 1000 }, now);
H.ok(v.stale === true && v.why === 'not_runner', 'pid not a runner => lock dead', v);
const dead = require('node:child_process').spawnSync(process.execPath, ['-e', 'process.exit(0)']);
v = RA.lockVerdict({ pid: dead.pid || 999999, started_ms: now - 1000, heartbeat_ms: now - 500 }, now);
H.ok(v.stale === true && (v.why === 'dead_pid' || v.why === 'not_runner'), 'dead pid => lock dead', v);
v = RA.lockVerdict(null, now);
H.ok(v.stale === true && v.why === 'empty', 'no lock => not held', v);
// بوقت مزيف (مفيش انتظار فعلي): الران اللي بينبض مش بيتسرق عند ٦٠ دقيقة، والساكت بيتسرق.
const t0 = now - 120 * MIN;
v = RA.lockVerdict({ pid: me, started_ms: t0, heartbeat_ms: t0 + 60 * MIN }, t0 + 61 * MIN);
H.ok(v.stale === false && v.why === 'active', 'fake time: heartbeated runner at 61m is NOT stolen', v);
v = RA.lockVerdict({ pid: me, started_ms: t0 }, t0 + 61 * MIN);
H.ok(v.stale === true && v.why === 'idle', 'fake time: silent runner at 61m IS stolen', v);
H.done();
