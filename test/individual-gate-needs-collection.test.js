'use strict';
// INDIVIDUAL-GATE-NEEDS-COLLECTION — بند 42 (مسار المحاسب والمراجع)
//   تشخيص الوكيل كان: «بوابة الفرد مشتغلة على قيد تحصيل معتمد في ledger — والـdeposit_receipts مش موجود».
//   التحقق: البوابة **مقصودة** كده — الفرد يدفع عربون قبل ما العربية تتحرك، والفئة الفاضية **بتدفع**
//   (الفاضي مش إعفاء). ومفيش قاعدة فلوس جديدة.
//   الإعفاء (قرار محمد ٢٠ ديسمبر + ٢٨ ديسمبر 282241170): «شركة أو مؤسسة موثقة وبياناتها كاملة» بس —
//   يعني فئة «شركة» **+ توثيق ١٠٠٪** (docscore). «مصنع» اتشال من الإعفاء، والفئة لوحدها مش كفاية.
//   الاختبار بيثبت السلوك ده على الكود الحالي (paygate.checkMove/guardMove) — مش بيغيّر أي حاجة.
//   node test/individual-gate-needs-collection.test.js
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
// صفوف الدفتر — بنفس شكل الصف الحقيقي (نوع + اعتماد + إلغاء)، والـstub بيرشّح زي استعلام البوابة بالظبط.
const ledRows = [
  { operation: 'OP-PAID', offer: 'OF-OP-PAID', net: 1000, currency: 'جنيه', type: 'تحصيل من عميل', review: 'معتمد', void: null },
  // camt بيقول ٥٠٠٠ والليدجر ٥٠٠ — البوابة تمشي على الليدجر وتسجل الفرق
  { operation: 'OP-CAMT-HIGH', offer: 'OF-OP-CAMT-HIGH', net: 500, currency: 'جنيه', type: 'تحصيل من عميل', review: 'معتمد', void: null },
];
const audits = [];
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: (...a) => ledRows.filter((r) => r.operation === a[0] || (r.offer === a[1] && !r.operation)), run: () => ({}) }), exec: () => {} },
  getSettings: () => ({}), setSetting: () => {}, audit: (u, a, e, c, d) => audits.push({ u, a, e, c, d }), noTest: () => '', now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });          // العربون ١٠٪ — من paysched (مصدر واحد)
stub('../scope', { moneyBoss: () => false });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });
const op = (code, cls, collected, client) => ({ code, status: 'تحت التشغيل', c_cur: 'جنيه', client_price: 10000, c_rate: 500, c_amt: 20, c_class: cls, client: client || ('C-' + code), offer: 'OF-' + code, collected });
const ops = new Map([
  ['OP-IND', op('OP-IND', 'فرد', 0)],
  ['OP-CO', op('OP-CO', 'شركة', 0, 'C-FULL')],           // شركة موثقة ١٠٠٪ ⇒ معفية
  ['OP-CO-NODOC', op('OP-CO-NODOC', 'شركة', 0, 'C-PART')], // شركة من غير توثيق كامل ⇒ مش معفية
  ['OP-FACTORY', op('OP-FACTORY', 'مصنع', 0, 'C-FULL')],   // «مصنع» مش إعفاء تلقائي
  ['OP-EMPTY', op('OP-EMPTY', '', 0)],
  ['OP-PAID', op('OP-PAID', 'فرد', 1000)],
  ['OP-CAMT-HIGH', op('OP-CAMT-HIGH', 'فرد', 5000)],   // camt أعلى من الليدجر (٥٠٠)
]);
// قرار محمد ٢٨ ديسمبر (282241170): الإعفاء = «شركة» **+ توثيق ١٠٠٪** (docscore) — الفئة لوحدها مش كفاية.
stub('../docscore', { partyScoreOf: (c) => (c === 'C-FULL' ? { pct: 100, missing: [] } : c === 'C-PART' ? { pct: 60, missing: ['سجل تجاري'] } : null) });
const comp = { maps: { ops }, R: { operations: Array.from(ops.values()) } };
stub('../compute', { computeAll: () => comp, curOf: (c) => String(c || 'جنيه') });
delete process.env.MOVE_PAY_GATE_MODE;
const PG = require('../paygate');

// ١) الفرد: عربون ١٠٪ = ١٠٠٠ ومفيش تحصيل ⇒ مقفول
const ind = PG.checkMove('OP-IND', comp);
ok(ind.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفرد من غير تحصيل = البوابة مقفولة', JSON.stringify(ind));
eq(ind.required, 1000, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: العربون المطلوب = ١٠٪ من ١٠٠٠٠ = ١٠٠٠');
eq(ind.missing, 1000, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الناقص = ١٠٠٠');
let th = null; try { PG.guardMove('OP-IND', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { th = e; }
ok(th && th.code === 'MOVE_PAY_GATE', 'INDIVIDUAL-GATE-NEEDS-COLLECTION: حارس التحرك بيرمي MOVE_PAY_GATE للفرد');

// ٢) الشركة الموثقة ١٠٠٪: إعفاء (قرار محمد ٢٠ ديسمبر: «شركة أو مؤسسة موثقة وبياناتها كاملة»)
const co = PG.checkMove('OP-CO', comp);
ok(co.ok === true, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الشركة الموثقة ١٠٠٪ معفية من العربون', JSON.stringify(co));
same(co.why, 'CLIENT_EXEMPT', 'INDIVIDUAL-GATE-NEEDS-COLLECTION: سبب الإعفاء CLIENT_EXEMPT');
eq(co.doc_pct, 100, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الإعفاء مسجّل بنسبة توثيق ١٠٠٪');

// ٢-ب) شركة من غير توثيق كامل: مش معفية (قرار ٢٨ ديسمبر — الفئة لوحدها مش كفاية)
const coNo = PG.checkMove('OP-CO-NODOC', comp);
ok(coNo.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: شركة من غير توثيق ١٠٠٪ بتدفع العربون', JSON.stringify(coNo));
eq(coNo.required, 1000, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: وعربونها ١٠٠٠ زي الفرد');

// ٢-ج) «مصنع» مش إعفاء تلقائي (اتشال من الإعفاء بقرار ٢٨ ديسمبر)
const fac = PG.checkMove('OP-FACTORY', comp);
ok(fac.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: المصنع مش معفي تلقائي', JSON.stringify(fac));

// ٣) الفئة الفاضية: **بتدفع** — الفاضي مش إعفاء
const em = PG.checkMove('OP-EMPTY', comp);
ok(em.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: العميل بفئة فاضية بيدفع (الفاضي مش إعفاء)', JSON.stringify(em));
eq(em.required, 1000, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفئة الفاضية عربونها ١٠٠٠ زي الفرد');

// ٤) الفرد اللي دفع العربون: البوابة بتفتح — من رقم الليدجر
const paid = PG.checkMove('OP-PAID', comp);
ok(paid.ok === true, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفرد اللي عليه تحصيل معتمد ١٠٠٠ بيعدي', JSON.stringify(paid));
eq(paid.collected, 1000, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: المتحصل المقروء = رقم الليدجر (١٠٠٠)');

// ٤-ب) camt أعلى من الليدجر: البوابة ما تتفتحش على الرقم الأعلى (fail-closed) والفرق يتسجل
const high = PG.checkMove('OP-CAMT-HIGH', comp);
ok(high.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: camt أعلى من الليدجر ما بيفتحش البوابة', JSON.stringify(high));
eq(high.collected, 500, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: البوابة حسبت ٥٠٠ (الليدجر) مش ٥٠٠٠ (camt)');
eq(high.missing, 500, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الناقص ٥٠٠ على رقم الليدجر');
{ const mm = audits.filter((a) => a.a === 'camt_mismatch');
  ok(mm.length === 1 && mm[0].d.camt === 5000 && mm[0].d.ledger === 500, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفرق متسجل camt_mismatch بالمبلغين', JSON.stringify(mm[0] && mm[0].d)); }

// ٥) المصدر: التحصيل من الدفتر المعتمد (نفس تعريف paygate الواحد) — مفيش تعريف تاني
const SRC = require('node:fs').readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok(/ST\.LEDGER_CLIENT_COLLECT[\s\S]{0,220}ST\.APPROVED/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مصدر التحصيل قيود الدفتر المعتمدة (تعريف واحد — ST.LEDGER_CLIENT_COLLECT + ST.APPROVED)');
ok(!/type='تحصيل من عميل'/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مفيش نص عربي حر في استعلام التحصيل');
ok(/ST\.CLIENT_COMPANY/.test(SRC) && /_ds\.pct === 100/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الإعفاء = شركة + توثيق ١٠٠٪ (قرار ٢٨ ديسمبر)');
ok(!/EXEMPT_CLASSES/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مفيش قايمة إعفاء بالفئة لوحدها');

console.log(fails ? `\n${fails} فشل` : '\nINDIVIDUAL-GATE-NEEDS-COLLECTION: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
