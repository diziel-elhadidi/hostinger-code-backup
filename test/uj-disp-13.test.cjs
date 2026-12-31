'use strict';
// ============================================================================
// test/uj-disp-13.test.cjs — UJ-DISP-13: دليل الاستجابة السريعة لكل نوع نزاع/حادث
//   العيب: الحادث بيتسجل بنوعه ودرجته، بس مفيش **إجراء مكتوب** لكل نوع — أول ٣٠ دقيقة
//   بتتحرك بالذاكرة والواتساب.
//   الإصلاح: 554b965 (disputeguide.js). الدليل: على 4a6ecede بيفشل، على 554b965 بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const stmt = { get: () => null, all: () => [], run: () => ({}) };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db: { prepare: () => stmt, exec: () => {} }, getRow: () => null, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noChange: () => {}, noTest: () => '' } };

let G = null, err = null;
try { G = require('../disputeguide'); } catch (e) { err = e; }
ok(!!G, 'UJ-DISP-13: موديول دليل الاستجابة موجود', err && err.message);
ok(G && Array.isArray(G.PHASES) && G.PHASES.length === 4, 'UJ-DISP-13: أربع مراحل زمنية (أول ٥ · ٥–١٥ · ١٥–٣٠ · بعد ٣٠)', G && G.PHASES);

const types = ['حادث مروري', 'حادث', 'عطل العربية', 'حجز', 'سرقة بضاعة', 'غش', 'وفاة'];
for (const t of types) {
  const pb = G && G.playbookFor(t);
  ok(pb && pb.steps && pb.steps.length >= 3, 'UJ-DISP-13: «' + t + '» ليه إجراء بخطوات', pb && pb.key);
}
const pb = G && G.playbookFor('حادث مروري');
ok(pb && pb.key === 'حادث', 'UJ-DISP-13: «حادث مروري» بيرجع لإجراء الحادث (alias من الإعدادات)', pb && pb.key);
ok(pb && pb.steps.every((s) => s.phase && G.PHASES.includes(s.phase)), 'UJ-DISP-13: كل خطوة ليها مرحلة زمنية معروفة', pb && pb.steps.map((s) => s.phase));
ok(pb && pb.steps.every((s) => s.who && s.ev), 'UJ-DISP-13: كل خطوة ليها مسؤول ودليل مطلوب', null);
ok(pb && pb.steps.some((s) => s.phase === G.PHASES[0]), 'UJ-DISP-13: فيه خطوات «أول ٥ دقائق» (الحاجات اللي مالهاش تأجيل)', null);
ok(pb && pb.steps.every((s, i) => s.n === i + 1), 'UJ-DISP-13: الخطوات مرقّمة بالترتيب', null);

const other = G && G.playbookFor('نوع مش معروف');
ok(other && other.key === 'أخرى' && other.steps.length >= 3, 'UJ-DISP-13: نوع مش معروف ⇒ إجراء «أخرى» مش صفحة فاضية', other && other.key);

// مفيش رقم طوارئ مكتوب في الكود — الرقم من الإعدادات
const SRC = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'disputeguide.js'), 'utf8');
ok(!/\b01\d{9}\b/.test(SRC), 'UJ-DISP-13: مفيش رقم موبايل مكتوب في الكود (الرقم من الإعدادات)', (SRC.match(/\b01\d{9}\b/) || [])[0]);
ok(/dispute_emergency_phone/.test(SRC), 'UJ-DISP-13: الرقم بيتقرا من إعداد dispute_emergency_phone', null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
