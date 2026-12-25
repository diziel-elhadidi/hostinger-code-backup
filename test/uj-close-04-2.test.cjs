'use strict';
// ============================================================================
// test/uj-close-04-2.test.cjs — UJ-CLOSE-04-2: بوابة مستندات الإقفال بتقفل افتراضيًا
//   العيب: closedocs كانت بتاخد الافتراضي العام (warn) — يعني الإقفال بيعدّي بمستندات ناقصة
//   وبيتسجل بس. الإصلاح: 9935382 — closedocs اتحطت في HARD = block مع contractgate.
//   الدليل: على 66387cc5 بيفشل، على 9935382 بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '' } };
delete process.env.CLOSEDOCS_GATE_MODE;
const W = require('../warngate');

ok(W.mode('closedocs') === 'block', 'UJ-CLOSE-04-2: closedocs بتمنع افتراضيًا (block) مش تحذير', W.mode('closedocs'));
ok(W.mode('contractgate') === 'block', 'UJ-CLOSE-04-2: contractgate لسه block (مفيش تراجع)', W.mode('contractgate'));
ok(W.mode('closedocs') !== W.DEF_MODE, 'UJ-CLOSE-04-2: closedocs مش بتاخد الافتراضي العام — ليها وضع صريح', W.DEF_MODE);
// الإعداد المكتوب بيتحترم
const p2 = require.resolve('../db');
require.cache[p2].exports.getSettings = () => ({ closedocs_gate_mode: 'off' });
delete require.cache[require.resolve('../warngate')];
const W2 = require('../warngate');
ok(W2.mode('closedocs') === 'off', 'UJ-CLOSE-04-2: الإعداد المكتوب (off) بيتحترم', W2.mode('closedocs'));
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
