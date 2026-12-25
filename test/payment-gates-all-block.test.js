'use strict';
// ============================================================================
// PAYMENT-GATES-13-OF-15-WARN — قرار محمد ٢٥ ديسمبر ٢٠٢٦: «كل البوابات تبقى منع مش تحذير».
//   قبل: warngate.js DEF_MODE='off'، والاستثناء الوحيد contractgate + closedocs = block
//         ⇒ ١٣ بوابة من ١٥ مفتوحة عمليًا (ولا منع ولا تحذير).
//   بعد: DEF_MODE='block' ⇒ الـ١٥ كلهم بيمنعوا من غير أي إعداد، والمفتاح لكل بوابة
//        (<name>_gate_mode) والبديل من البيئة (<NAME>_GATE_MODE) لسه بيغيّروا السلوك.
//   node test/payment-gates-all-block.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

let SETTINGS = {};
const audits = [];
stub('../db', {
  db: { prepare: () => ({ get: () => ({ c: 0 }), all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => SETTINGS, audit: (w, a, e, c, d) => audits.push({ a, e, c, d }), now: () => '2026-12-25T09:00:00Z',
});
for (const n of ['PERIODLOCK', 'OWNERLOCK', 'LINKING_PAY', 'PRICEAPPROVE', 'CUSTOMEROWNER', 'CONTRACTGATE', 'CLOSEGUARD', 'CLOSEDOCS', 'PLACES_DOCS', 'OWNERGATE', 'LINKING_OWNER', 'ORGTGATE', 'AXLELOAD', 'AXLEWEIGH', 'CREDITHOLD']) delete process.env[n + '_GATE_MODE'];

const W = require('../warngate');

// ١) الـ١٥ بوابة كلهم «منع» من غير أي إعداد
const modes = W.NAMES.map((n) => ({ n, m: W.mode(n) }));
const notBlock = modes.filter((x) => x.m !== 'block');
ok(W.NAMES.length === 15, 'PAYMENT-GATES: عدد البوابات ١٥', String(W.NAMES.length));
ok(notBlock.length === 0, 'PAYMENT-GATES: كل الـ١٥ بوابة على «منع» من غير إعداد', JSON.stringify(notBlock));
for (const x of modes) ok(x.m === 'block', 'PAYMENT-GATES: بوابة «' + x.n + '» = منع (block)');

// ٢) البوابة بتمنع فعلًا (ok:false) لما الحالة تبقى «كانت هتترفض»
const g = W.gate('periodlock', true, 'P-1', { why: 'شهر مقفول' });
ok(g.ok === false && g.mode === 'block', 'PAYMENT-GATES: gate() بترفض في وضع المنع', JSON.stringify(g));
const g2 = W.gate('periodlock', false, 'P-2', {});
ok(g2.ok === true, 'PAYMENT-GATES: الحالة السليمة مابتتوقفش');

// ٣) المفتاح لكل بوابة لسه بيغيّر سلوكها (المرونة اللي كانت موجودة ماتشالتش)
SETTINGS = { axleload_gate_mode: 'warn' };
ok(W.mode('axleload') === 'warn', 'PAYMENT-GATES: مفتاح البوابة في الإعدادات بيتحترم (axleload=warn)');
const g3 = W.gate('axleload', true, 'OP-9', { tons: 70 });
ok(g3.ok === true && g3.would_block === true, 'PAYMENT-GATES: وضع التحذير الصريح بيسجل ولا يمنع', JSON.stringify(g3));
SETTINGS = { axleload_gate_mode: 'off' };
ok(W.mode('axleload') === 'off', 'PAYMENT-GATES: الإيقاف الصريح لبوابة لسه شغال');

// ٤) بديل البيئة
SETTINGS = {};
process.env.PERIODLOCK_GATE_MODE = 'warn';
ok(W.mode('periodlock') === 'warn', 'PAYMENT-GATES: بديل البيئة <NAME>_GATE_MODE شغال');
delete process.env.PERIODLOCK_GATE_MODE;
ok(W.mode('periodlock') === 'block', 'PAYMENT-GATES: وبعد شيله بيرجع للمنع');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'PAYMENT-GATES-13-OF-15-WARN: كل الفحوص نجحت — ١٥ بوابة بقت منع'));
process.exit(fails ? 1 : 0);
