'use strict';
// ============================================================================
// test/uj-plan-8.test.cjs — UJ-PLAN-8: كيان خطط النقل + مسار البوابة
//   اللي كان ناقص: مفيش كيان «خطة نقل» أصلًا ولا مسار `/api/portal/plans`.
//   الإصلاح: 7f19efee (transportplans.js + الراوت + الواجهة). الدليل: على 3714dc9e بيفشل.
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

let T = null, err = null;
try { T = require('../transportplans'); } catch (e) { err = e; }
ok(!!T, 'UJ-PLAN-8: موديول خطط النقل موجود', err && err.message);
ok(T && typeof T.create === 'function' && typeof T.serve === 'function', 'UJ-PLAN-8: الموديول بيصدّر create وserve (الكيان والراوت)', T && Object.keys(T).slice(0, 8));

ok(T && Array.isArray(T.FREQ) && T.FREQ.includes('مرة واحدة'), 'UJ-PLAN-8: التكرارات معرّفة (مرة واحدة/أسبوعي/….)', T && T.FREQ);
ok(T && T.STATUS && T.STATUS.CANCELLED, 'UJ-PLAN-8: حالات الخطة معرّفة (منها ملغاة)', T && T.STATUS);
ok(T && Array.isArray(T.PERMIT_REQS) && T.PERMIT_REQS.length >= 1, 'UJ-PLAN-8: أنواع التصاريح معرّفة (نقل/ميناء/مصنع)', T && T.PERMIT_REQS);
ok(T && Array.isArray(T.DEFAULT_BANNED) && T.DEFAULT_BANNED.length >= 1, 'UJ-PLAN-8: قايمة المواد الممنوعة الافتراضية موجودة', T && T.DEFAULT_BANNED);
ok(T && Number(T.MAX_PLANS) > 0 && Number(T.REMIND_DAYS) > 0, 'UJ-PLAN-8: سقف الخطط ومدد التذكير معرّفين', T && { MAX_PLANS: T.MAX_PLANS, REMIND_DAYS: T.REMIND_DAYS });

const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/transportplans/.test(SRV), 'UJ-PLAN-8: الراوت موصول في server.js', false);
ok(/portal\/plans|plans/.test(SRV) && /\.serve\(/.test(SRV), 'UJ-PLAN-8: السيرفر بينادي serve على مسار البوابة', false);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
