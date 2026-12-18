// بند 481: قفل الزوج (حساب + IP) — 10 فشل في 24 ساعة. الزوج اللي سبق له نجاح = إنذار بس، مش قفل.
'use strict';
const path = require('path'), fs = require('fs');
const drill = path.join(process.env.HOME, 'domains/test.diziel.app/restore-drill-t481');
fs.mkdirSync(drill, { recursive: true }); fs.writeFileSync(path.join(drill, '.drill'), '');
process.env.DATA_DIR = drill;
process.env.DIZIEL_DRILL = '1';
process.env.NODE_ENV = 'test';
const D = require('../db');
const L = require('../loginlock');
const T0 = Date.parse('2026-12-17T10:00:00Z');
const RUN = String(Date.now()).slice(-7);
const IPA = 'run-' + RUN + '-a', IPB = 'run-' + RUN + '-b', IPC = 'run-' + RUN + '-c', IPD = 'run-' + RUN + '-d', IPE = 'run-' + RUN + '-e';
let bad = 0;
const ck = (name, cond, extra) => { if (!cond) bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' -> ' + extra : '')); };
L.ensure(D);

// (1) زوج جديد عمره ما نجح: 9 مفتوح، العاشرة تقفل
for (let i = 0; i < 9; i++) L.noteFail(D, IPA, 'elhadidi', T0 + i * 1800e3);
ck('new_pair_nine_open', L.lockedFor(D, IPA, 'elhadidi', T0 + 9 * 1800e3) === 0);
const r10 = L.noteFail(D, IPA, 'elhadidi', T0 + 9 * 1800e3);
ck('new_pair_tenth_locks', !!r10.locked_until, JSON.stringify(r10));
ck('lock_blocks_same_pair', L.lockedFor(D, IPA, 'elhadidi', T0 + 9 * 1800e3 + 60e3) > 0);
ck('lock_expires', L.lockedFor(D, IPA, 'elhadidi', T0 + 9 * 1800e3 + 6 * 3600e3 + 1000) === 0);

// (2) الحساب من IP تاني = مفتوح دايمًا
ck('other_ip_open', L.lockedFor(D, IPB, 'elhadidi', T0) === 0);

// (3) زوج سبق له دخول ناجح: 15 فشل = إنذار بس ومفيش قفل (ده اللي main طلبه)
L.reset(D, IPC, 'elhadidi', T0);
let last = null;
for (let i = 0; i < 15; i++) last = L.noteFail(D, IPC, 'elhadidi', T0 + i * 60e3);
ck('known_pair_never_locks', L.lockedFor(D, IPC, 'elhadidi', T0 + 16 * 60e3) === 0);
ck('known_pair_alerts', last && last.alert === true && last.ever_ok === 1, JSON.stringify(last));

// (4) النافذة: 10 محاولات متباعدة أكتر من 24 ساعة = مش قفل
for (let i = 0; i < 10; i++) L.noteFail(D, IPD, 'elhadidi', T0 + i * 3 * 3600e3);
ck('window_resets', L.lockedFor(D, IPD, 'elhadidi', T0 + 10 * 3 * 3600e3) === 0);

// (5) نجاح بعد قفل سابق = الزوج بقى موثوق والعدّاد اتصفّر
for (let i = 0; i < 12; i++) L.noteFail(D, IPE, 'elhadidi', T0);
const lockedBefore = L.lockedFor(D, IPE, 'elhadidi', T0 + 60e3) > 0;
L.reset(D, IPE, 'elhadidi', T0 + 120e3);
ck('success_clears_lock', lockedBefore && L.lockedFor(D, IPE, 'elhadidi', T0 + 180e3) === 0);

console.log(bad ? 'RESULT FAIL ' + bad : 'RESULT PASS 9/9');
try { fs.rmSync(drill, { recursive: true, force: true }); console.log('DRILL_CLEANED'); } catch (e) {}
process.exit(bad ? 1 : 0);
