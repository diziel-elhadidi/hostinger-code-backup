'use strict';
// ============================================================================
// test/harness-english-ok-markers.test.cjs — HARNESS-ENGLISH-OK-MARKERS
//   العيب: الاختبارات بتطبع علامتين — عربي (✓/✗) وإنجليزي (ok/x في أول السطر) — والعدّاد
//   القديم كان بيعد العربي بس، فسجّل ✓0 ✗0 لتيست فيه ١٢ ناجح.
//   الإصلاح: c95748d (test/_marks.countMarks). الدليل: على fabe3f33 بيفشل، على c95748d بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

let M = null, err = null;
try { M = require('./_marks'); } catch (e) { err = e; }
ok(!!M && typeof M.countMarks === 'function', 'HARNESS-ENGLISH-OK-MARKERS: عدّاد العلامات موجود (test/_marks.countMarks)', err && err.message);

const c1 = M ? M.countMarks('✓ أ\n✓ ب\n✗ ج') : null;
ok(c1 && c1.pass === 2 && c1.fail === 1, 'HARNESS-ENGLISH-OK-MARKERS: العلامات العربي بتتعد صح', c1);

const c2 = M ? M.countMarks('ok first\nok second\nx third\nnot ok here\n') : null;
ok(c2 && c2.pass === 2 && c2.fail === 1, 'HARNESS-ENGLISH-OK-MARKERS: ok/x الإنجليزي في أول السطر بيتعد', c2);

const c3 = M ? M.countMarks('ok english\n✓ arabic\nx eng fail\n✗ ar fail') : null;
ok(c3 && c3.pass === 2 && c3.fail === 2, 'HARNESS-ENGLISH-OK-MARKERS: الاتنين مع بعض في نفس المخرَج', c3);

const c4 = M ? M.countMarks('') : null;
ok(c4 && c4.pass === 0 && c4.fail === 0, 'HARNESS-ENGLISH-OK-MARKERS: مخرَج فاضي = صفر (مفيش عدّ وهمي)', c4);

const RA = require('node:fs').readFileSync(require('node:path').join(__dirname, 'run-all.js'), 'utf8');
ok(/countMarks/.test(RA), 'HARNESS-ENGLISH-OK-MARKERS: run-all بيستخدم العدّاد المشترك', null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
