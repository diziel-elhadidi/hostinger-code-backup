'use strict';
// ============================================================================
// test/payment-gates-default-block.behavior.test.js — PAYMENT-GATES-13-OF-15-WARN
//   قرار محمد ٢٥ ديسمبر (تليجرام 249741829): كل البوابات «منع» مش تحذير،
//   والاستثناء بالاسم: closedocs و places_docs تحذير (قراره برضه).
//   اللي بيتقاس (قيمة): وضع كل بوابة من الـ١٧ على قاعدة إعدادات فاضية،
//   وسلوك gate() نفسه (بتمنع ولا بتسجل)، والمفتاح الصريح لسه بيغيّر الوضع.
//   الهارنس: test/_api-fixture.js
//   node test/payment-gates-default-block.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('gates');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const W = require('../warngate');
const WARN_ONLY = ['closedocs', 'places_docs'];   // قرار محمد: البندين دول تحذير مش منع
const shouldBlock = W.NAMES.filter((n) => !WARN_ONLY.includes(n));

// ١) الوضع الافتراضي: ١٥ منع + ٢ تحذير من غير أي إعداد
const modes = {};
for (const n of W.NAMES) modes[n] = W.mode(n);
const warnNow = W.NAMES.filter((n) => modes[n] === 'warn');
const offNow = W.NAMES.filter((n) => modes[n] === 'off');
ok(offNow.length === 0, 'مفيش ولا بوابة مطفية بالسكوت', offNow);
ok(warnNow.length === 2 && WARN_ONLY.every((n) => warnNow.includes(n)), 'التحذير اتنين بس: closedocs · places_docs', warnNow);
ok(shouldBlock.length === 15 && shouldBlock.every((n) => modes[n] === 'block'), 'الـ١٥ الباقيين منع افتراضي', { block: shouldBlock.filter((n) => modes[n] === 'block').length, total: shouldBlock.length, غير_block: shouldBlock.filter((n) => modes[n] !== 'block').map((n) => n + '=' + modes[n]) });

// ٢) السلوك نفسه: gate() بتمنع في المنع، وبتسجل وبتعدي في التحذير
const g1 = W.gate('periodlock', true, 'T-GATE-1', { t: 1 });
ok(g1.ok === false && g1.mode === 'block', 'gate(periodlock) بتمنع فعلًا', g1);
const g2 = W.gate('closedocs', true, 'T-GATE-2', { t: 2 });
ok(g2.ok === true && g2.would_block === true, 'gate(closedocs) بتسجل وبتعدي (تحذير)', g2);
ok(W.count('closedocs') >= 1, 'closedocs: الحالة اللي كانت هتترفض اتسجلت في dz_closedocs_warn', W.count('closedocs'));
const g3 = W.gate('periodlock', false, 'T-GATE-3', { t: 3 });
ok(g3.ok === true, 'gate() بتعدي لما مفيش مخالفة', g3);

// ٣) المفتاح الصريح لسه بيغيّر الوضع (من غير نشر)
F.setting('periodlock_gate_mode', 'warn');
ok(W.mode('periodlock') === 'warn' && W.gate('periodlock', true, 'T-GATE-4', {}).ok === true, 'periodlock_gate_mode=warn بترجّعها تحذير', W.mode('periodlock'));
F.setting('closedocs_gate_mode', 'block');
ok(W.mode('closedocs') === 'block' && W.gate('closedocs', true, 'T-GATE-5', {}).ok === false, 'closedocs_gate_mode=block بتخلّيها تمنع', W.mode('closedocs'));
F.setting('axleload_gate_mode', 'off');
ok(W.mode('axleload') === 'off', 'axleload_gate_mode=off بتطفيها', W.mode('axleload'));

// ٤) شاشة البوابات الموحدة بتقرا نفس الأرقام
const sc = W.screen();
ok(sc.counts.total >= 17, 'الشاشة بتعدّ كل البوابات', sc.counts);
ok(sc.code_default === 'block', 'الافتراضي في الكود block', sc.code_default);

console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
F.done();
process.exit(fail ? 1 : 0);
