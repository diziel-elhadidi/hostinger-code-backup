'use strict';
// PAY-GATE-IN-WARN-MODE — بند 300 (مسار المحاسب والمراجع)
//   الحالة قبل: بوابة الدفع كانت في وضع warn — بتسجل ومش بتمنع.
//   قرار محمد (تليجرام 240678440 · «قرارات محمد» صف ١٤٦ · أمر-٢٦٨): الافتراضي **منع** مش تحذير.
//   الاختبار بيتأكد إن البوابة (التحميل + التحرك) بترجع «منع» لما مفيش إعداد، والقراءة الافتراضية
//   بتتسجل في التدقيق (gate_default_used) عشان تبان ومتكونش صامتة.
//   node test/paygate-default-block.test.js
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

// ---- بدائل: db وcompute وpaysched (الاختبار عن وضع البوابة بس، مش عن الحساب) ----
const audited = [];
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
let settings = {};
stub('../db', { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, audit: (u, a, e, c, d) => audited.push({ u, a, e, c, d }), noTest: () => '', now: () => '2026-12-25T00:00:00Z' });
stub('../compute', { computeAll: () => ({ maps: { ops: new Map() }, R: { operations: [] } }), curOf: (c) => String(c || 'جنيه') });
stub('../paysched', { pcts: () => [10, 50, 40] });
stub('../scope', { moneyBoss: () => false });
stub('../extras', { isFin: () => false });

delete process.env.LOAD_PAY_GATE_MODE;
delete process.env.MOVE_PAY_GATE_MODE;

const PG = require('../paygate');

same(PG.DEF_MODE, 'block', 'PAY-GATE-IN-WARN-MODE: الافتراضي في الكود «منع» مش «تحذير»');
same(PG.mode(), 'block', 'PAY-GATE-IN-WARN-MODE: من غير أي إعداد، بوابة التحميل = منع');
same(PG.moveMode(), 'block', 'PAY-GATE-IN-WARN-MODE: من غير أي إعداد، بوابة التحرك (الديبوزيت) = منع');
ok(audited.some((a) => a.a === 'gate_default_used' && a.c === 'load_pay_gate_mode'), 'PAY-GATE-IN-WARN-MODE: القراءة الافتراضية اتسجلت في التدقيق (مش صامتة)');

settings = { load_pay_gate_mode: 'warn', move_pay_gate_mode: 'warn' };
same(PG.mode(), 'warn', 'PAY-GATE-IN-WARN-MODE: الإعداد المكتوب بيتحترم (warn لو حد ظبطه بنفسه)');
same(PG.moveMode(), 'warn', 'PAY-GATE-IN-WARN-MODE: نفس القاعدة لبوابة التحرك');

settings = { load_pay_gate_mode: 'block', move_pay_gate_mode: 'block' };
same(PG.mode(), 'block', 'PAY-GATE-IN-WARN-MODE: الإعداد «منع» شغال');

settings = {};
process.env.LOAD_PAY_GATE_MODE = 'warn';
same(PG.mode(), 'warn', 'PAY-GATE-IN-WARN-MODE: متغير البيئة لسه بيشتغل (مخرج طوارئ صريح)');
delete process.env.LOAD_PAY_GATE_MODE;
same(PG.mode(), 'block', 'PAY-GATE-IN-WARN-MODE: بعد شيل متغير البيئة رجع «منع»');

console.log(fails ? `\n${fails} فشل` : '\nPAY-GATE-IN-WARN-MODE: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
