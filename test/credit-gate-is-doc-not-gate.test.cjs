'use strict';
// ============================================================================
// test/credit-gate-is-doc-not-gate.test.cjs — CREDIT-GATE-IS-DOC-NOT-GATE (مسار الفلوس)
//   العيب: check() كانت بوابة توثيق مش بوابة منع — بترجع «مسموح» من أول سطر ومن غير أي حساب،
//   فسقف الائتمان مش بيمنع أي بيع بالأجل.
//   الإصلاح: bb2961e5 — check(code) بتحسب الالتزام فعليًا وبترجّع over/limit/after/ratio.
//   الدليل: على الأب بيفشل، على bb2961e5 بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };

const OFFERS = {
  'OF-OVER': { code: 'OF-OVER', client: 'C-1', price: 500, trucks_needed: 1, pay_terms: 'آجل' },
  'OF-CASH': { code: 'OF-CASH', client: 'C-1', price: 500, trucks_needed: 1, pay_terms: 'عند التسليم' },
  'OF-SMALL': { code: 'OF-SMALL', client: 'C-2', price: 100, trucks_needed: 1, pay_terms: 'آجل' },
  'OF-NULL': { code: 'OF-NULL', client: 'C-3', price: 300, trucks_needed: 1, pay_terms: 'آجل' },
};
stub('../db', { db: { prepare: (sql) => ({ get: (a) => (/FROM offers/.test(String(sql)) ? (OFFERS[a] || null) : null), all: () => [], run: () => ({}) }), exec: () => {} }, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T00:00:00Z' });
stub('../compute', { computeAll: () => ({ R: {
  parties: [{ code: 'C-1', name: 'عميل كبير', credit_limit: 1000, balance: 900, open_wo_value: 0 }, { code: 'C-2', name: 'عميل صغير', credit_limit: 5000, balance: 0, open_wo_value: 0 }, { code: 'C-3', name: 'عميل بلا حد', credit_limit: null, balance: 0, open_wo_value: 0 }],
  offers: [], operations: [] } }), curOf: (c) => String(c || 'جنيه'), BASE: 'جنيه' });

let G = null, err = null;
try { G = require('../credit-gate'); } catch (e) { err = e; }
ok(!!G && typeof G.check === 'function', 'CREDIT-GATE-IS-DOC-NOT-GATE: check موجودة', err && err.message);

const over = G.check('OF-OVER');
ok(over && over.over === true, 'CREDIT-GATE-IS-DOC-NOT-GATE: عرض بيعدّي سقف العميل ⇒ over=true (بوابة منع)', over);
ok(over && over.limit === 1000 && over.after === 1400, 'CREDIT-GATE-IS-DOC-NOT-GATE: الحد والالتزام بعد الطلب محسوبين فعليًا', over && { limit: over.limit, after: over.after });
// ٢٥ ديسمبر (قرار محمد ٧ على الرأس): فوق الحد ⇒ منع صريح. حقل ratio اتشال من الرد،
// فبدل ما نمسك شكل الرد بنمسك القرار نفسه.
ok(over && over.blocked === true && over.code === 'CREDIT_OVER_LIMIT', 'CREDIT-GATE-IS-DOC-NOT-GATE: فوق الحد ⇒ منع صريح (blocked + CREDIT_OVER_LIMIT)', over && { blocked: over.blocked, code: over.code });

// من الملف القديم (credit-gate-is-doc-not-gate.test.js) — اتشال لأنه كان بيثبّت أسماء داخلية، والتأكيدين دول اتنقلوا هنا:
{ const nul = G.check('OF-NULL');
  ok(nul && nul.limit === 0, 'CREDIT-GATE-IS-DOC-NOT-GATE: الحد NULL بيتقرا صفر مش «متعطل»', nul && nul.limit);
  ok(nul && nul.over === true, 'CREDIT-GATE-IS-DOC-NOT-GATE: الحد صفر/null بيمنع البيع بالأجل', nul && nul.over);
  ok(!/حد ائتماني|حد ائتمان/.test(String((nul && nul.message) || '')), 'CREDIT-GATE-IS-DOC-NOT-GATE: رد البوابة مافيهوش مصطلح «حد ائتماني»', nul && nul.message);
}

const cash = G.check('OF-CASH');
ok(cash && cash.over === false, 'CREDIT-GATE-IS-DOC-NOT-GATE: الدفع عند التسليم مش بيع بالأجل ⇒ مش مقفول', cash);

const small = G.check('OF-SMALL');
ok(small && small.over === false && small.limit === 5000, 'CREDIT-GATE-IS-DOC-NOT-GATE: عرض جوّه السقف ⇒ مش مقفول', small && { over: small.over, limit: small.limit });

const ghost = G.check('OF-GHOST');
// عرض مش موجود = مش قادرين نحسب ⇒ رد صريح بإن مفيش حكم (مش قفل كاذب ومش مرور أعمى)
ok(ghost && ghost.ok === false && ghost.over === false && ghost.code === 'OFFER_NOT_FOUND', 'CREDIT-GATE-IS-DOC-NOT-GATE: عرض مش موجود ⇒ مفيش قفل كاذب ورد صريح OFFER_NOT_FOUND', ghost);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
