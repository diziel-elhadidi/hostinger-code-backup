'use strict';
// ============================================================================
// test/uj-rp-11.test.cjs — UJ-RP-11 (بند ٢٢٤): تقرير إثبات التسليم (POD)
//   اللي كان ناقص: مفيش تقرير من النقلة بيثبت التسليم (وقت التحميل/التفريغ · تأكيد العميل ·
//   صور · كود تحقق)، ومفيش بوابة إصدار بتمنع الإصدار من غير تأكيد أو استثناء مكتوب.
//   الإصلاح: 8f9177a (podreport.js + الراوتات). الدليل: على 87d18e13 بيفشل، على 8f9177a بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const OPS = {
  'OP-NEW': { code: 'OP-NEW', status: 'تم التحميل', client: 'C-1', client_name: 'عميل', driver: 'DR-1', driver_name: 'سواق', truck: 'TR-1', plate: 'ط ط ج 123' },
  'OP-DONE': { code: 'OP-DONE', status: 'تم التسليم', client: 'C-1', client_name: 'عميل', driver: 'DR-1', driver_name: 'سواق', truck: 'TR-1', plate: 'ط ط ج 123' },
};
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: {
  db: { prepare: (sql) => ({ get: (...a) => (/FROM operations/.test(String(sql)) ? (OPS[a[0]] || null) : null), all: () => [], run: () => ({}) }), exec: () => {} },
  getRow: (t, code) => (t === 'operations' ? (OPS[code] || null) : null),
  insert: () => 'X', update: () => {}, audit: () => {}, now: () => '2026-12-25T00:00:00Z', noTest: () => '', getSettings: () => ({}), setSetting: () => {} } };
const pc = require.resolve('../compute');
require.cache[pc] = { id: pc, filename: pc, loaded: true, exports: { computeAll: () => { throw new Error('compute off in test'); }, curOf: (c) => String(c || 'جنيه'), BASE: 'جنيه' } };

let P = null, err = null;
try { P = require('../podreport'); } catch (e) { err = e; }
ok(!!P, 'UJ-RP-11: موديول تقرير التسليم موجود', err && err.message);
ok(P && typeof P.build === 'function' && typeof P.issue === 'function', 'UJ-RP-11: build وissue موجودين', P && Object.keys(P).slice(0, 8));
ok(P && Array.isArray(P.READY_STATUS) && P.READY_STATUS.length > 0, 'UJ-RP-11: حالات النقلة اللي يتقبل منها التقرير معرّفة', P && P.READY_STATUS);
ok(P && Array.isArray(P.ISSUE_ROLES) && P.ISSUE_ROLES.length > 0, 'UJ-RP-11: أدوار إصدار التقرير معرّفة', P && P.ISSUE_ROLES);

let b = null, e1 = null;
try { b = P.build('OP-NEW'); } catch (e) { e1 = e; }
ok(!e1 && b, 'UJ-RP-11: التقرير بيتبني من النقلة', e1 && String(e1.message).slice(0, 120));
ok(b && b.ready === false && b.blockers.length > 0, 'UJ-RP-11: نقلة مش مسلّمة ⇒ التقرير مش جاهز (blockers)', b && b.blockers);
ok(b && b.blockers.join(' ').match(/تأكيد|توقيع/), 'UJ-RP-11: تأكيد العميل من شروط الإصدار', b && b.blockers);
ok(b && b.blockers.join(' ').match(/التسليم|بعد التسليم/), 'UJ-RP-11: حالة النقلة من شروط الإصدار', b && b.blockers);
ok(b && b.missing && b.missing.length >= b.blockers.length, 'UJ-RP-11: التقرير بيرجّع قايمة الناقص كاملة', b && b.missing.length);
ok(b && b.times && typeof b.times === 'object' && b.time_sources, 'UJ-RP-11: أوقات التحميل/التفريغ ومصدر كل وقت على التقرير', b && { times: Object.keys(b.times), src: b.time_sources });

let e2 = null;
try { P.build('OP-GHOST'); } catch (e) { e2 = e; }
ok(!!e2, 'UJ-RP-11: نقلة مش موجودة ⇒ خطأ صريح مش تقرير فاضي', e2 && String(e2.message).slice(0, 60));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
