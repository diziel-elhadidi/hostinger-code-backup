'use strict';
// ============================================================================
// test/uj-close-04-2.test.cjs — UJ-CLOSE-04-2: بوابة مستندات الإقفال بتقفل افتراضيًا
//   العيب: closedocs كانت بتاخد الافتراضي العام (warn) — يعني الإقفال بيعدّي بمستندات ناقصة
//   وبيتسجل بس. الإصلاح: 9935382 — closedocs اتحطت في HARD = block مع contractgate.
//   الدليل: على 66387cc5 بيفشل، على 9935382 بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const AUD = [];   // سطر التدقيق: بنشوف warngate بيسجّل ولا لأ
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, getSettings: () => ({}), setSetting: () => {}, audit: (...a) => { AUD.push(a); }, noTest: () => '' } };
delete process.env.CLOSEDOCS_GATE_MODE;
const W = require('../warngate');

ok(W.mode('closedocs') === 'warn', 'UJ-CLOSE-04-2: closedocs بتحذير افتراضيًا (warn) مش منع', W.mode('closedocs'));
ok(W.mode('contractgate') === 'block', 'UJ-CLOSE-04-2: contractgate لسه block (مفيش تراجع)', W.mode('contractgate'));
ok(W.WARN_ONLY.closedocs === 'warn', 'UJ-CLOSE-04-2: closedocs وضع صريح (WARN_ONLY) — مش الافتراضي العام', W.DEF_MODE);
const gr = W.gate('closedocs', true, 'UJ-T-1', {});
ok(gr.ok === true && gr.would_block === true && gr.mode === 'warn', 'UJ-CLOSE-04-2: الوضع تحذير — بيسجل ومش بيمنع', JSON.stringify(gr));
ok(AUD.some((a) => String(a[1]) === 'warngate_would_block'), 'UJ-CLOSE-04-2: سطر التدقيق warngate_would_block اتكتب', JSON.stringify(AUD.slice(-1)));
// الإعداد المكتوب بيتحترم
const p2 = require.resolve('../db');
require.cache[p2].exports.getSettings = () => ({ closedocs_gate_mode: 'off' });
delete require.cache[require.resolve('../warngate')];
const W2 = require('../warngate');
ok(W2.mode('closedocs') === 'off', 'UJ-CLOSE-04-2: الإعداد المكتوب (off) بيتحترم', W2.mode('closedocs'));
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
