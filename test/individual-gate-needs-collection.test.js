'use strict';
// INDIVIDUAL-GATE-NEEDS-COLLECTION — بند 42 (مسار المحاسب والمراجع)
//   تشخيص الوكيل كان: «بوابة الفرد مشتغلة على قيد تحصيل معتمد في ledger — والـdeposit_receipts مش موجود».
//   التحقق: البوابة **مقصودة** كده — قرار محمد ٢٠٢٦/١٢/٠٧٠: الفرد يدفع عربون قبل ما العربية تتحرك،
//   والإعفاء لـ«شركة/مصنع» بس، والفئة الفاضية **بتدفع** (الفاضي مش إعفاء). ومفيش قاعدة فلوس جديدة.
//   الاختبار بيثبت السلوك ده على الكود الحالي (paygate.checkMove/guardMove) — مش بيغيّر أي حاجة.
//   node test/individual-gate-needs-collection.test.js
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
// ٣١ ديسمبر ٢٠٢٦: القيد لازم شكله كامل — النوع والاعتماد والإلغاء. قبل كده كان ناقص،
// فـpaidFor كان بيرجّع صفر والاختبار كان بيقول «البوابة مش بتقرا الدفتر» وهو غلط في الفيكستشر.
const ledRows = [{ operation: 'OP-PAID', offer: 'OF-OP-PAID', net: 1030, currency: 'جنيه', type: 'تحصيل من عميل', review: 'معتمد', void: null }];
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => ledRows.slice(), run: () => ({}) }), exec: () => {} },
  getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });          // العربون ١٠٪ — من paysched (مصدر واحد)
stub('../scope', { moneyBoss: () => false });
stub('../docscore', { partyScoreOf: (c) => (String(c || '') === 'CL-FULL' ? { pct: 100, missing: [] } : { pct: 40, missing: ['x'] }) });
stub('../depositexempt', { activeFor: () => null });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });
const op = (code, cls, collected, client) => ({ code, status: 'تحت التشغيل', c_cur: 'جنيه', client_price: 10000, c_rate: 500, c_amt: 20, c_class: cls, client: client || 'CL-' + code, offer: 'OF-' + code, collected });
const ops = new Map([
  ['OP-IND', op('OP-IND', 'فرد', 0)],
  ['OP-CO', op('OP-CO', 'شركة', 0, 'CL-FULL')],   // شركة + توثيق ١٠٠٪ ⇒ معفية (قرار ٢٨ ديسمبر)
  ['OP-EMPTY', op('OP-EMPTY', '', 0)],
  ['OP-PAID', op('OP-PAID', 'فرد', 1000)],
]);
const comp = { maps: { ops }, R: { operations: Array.from(ops.values()) } };
stub('../compute', { computeAll: () => comp, curOf: (c) => String(c || 'جنيه') });
delete process.env.MOVE_PAY_GATE_MODE;
const PG = require('../paygate');

// ١) الفرد: عربون ١٠٪ = ١٠٠٠ ومفيش تحصيل ⇒ مقفول
const ind = PG.checkMove('OP-IND', comp);
ok(ind.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفرد من غير تحصيل = البوابة مقفولة', JSON.stringify(ind));
eq(ind.required, 1030, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: العربون المطلوب = ١٠٪ من المستحق (١٠٠٠٠ + ٣٠٠ إداري) = ١٠٣٠');
eq(ind.missing, 1030, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الناقص = ١٠٣٠');
let th = null; try { PG.guardMove('OP-IND', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { th = e; }
ok(th && th.code === 'MOVE_PAY_GATE', 'INDIVIDUAL-GATE-NEEDS-COLLECTION: حارس التحرك بيرمي MOVE_PAY_GATE للفرد');

// ٢) الشركة: إعفاء صريح (قرار محمد ٢٠٢٦/١٢/٠٧٠)
const co = PG.checkMove('OP-CO', comp);
ok(co.ok === true, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الشركة معفية من العربون (قرار محمد)');
same(co.why, 'CLIENT_EXEMPT', 'INDIVIDUAL-GATE-NEEDS-COLLECTION: سبب الإعفاء CLIENT_EXEMPT');

// ٣) الفئة الفاضية: **بتدفع** — الفاضي مش إعفاء
const em = PG.checkMove('OP-EMPTY', comp);
ok(em.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: العميل بفئة فاضية بيدفع (الفاضي مش إعفاء)', JSON.stringify(em));
// ٣١ ديسمبر ٢٠٢٦: العربون على **مستحق العميل** (فيه الإداري) مش على السعر الخام —
// قرار موثّق في paygate.requiredMove (DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS).
// ١٠٠٠٠ سعر + ٣٠٠ إداري = ١٠٣٠٠ × ١٠٪ = ١٠٣٠.
eq(em.required, 1030, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفئة الفاضية عربونها ١٠٣٠ (١٠٪ من المستحق اللي فيه الإداري)');

// ٤) الفرد اللي دفع العربون: البوابة بتفتح
const paid = PG.checkMove('OP-PAID', comp);
// التحصيل المعتمد بيتقرا من الدفتر — والفرد اللي دفع المطلوب بيعدي.
ok(paid.collected === 1030, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: التحصيل المعتمد بيتقرا من الدفتر (١٠٣٠)', JSON.stringify(paid));
ok(paid.ok === true && paid.missing === 0, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفرد اللي عليه تحصيل معتمد ١٠٣٠ بيعدي', JSON.stringify(paid));

// ٥) المصدر: التحصيل من الدفتر المعتمد (نفس تعريف paygate الواحد) — مفيش تعريف تاني
const SRC = require('node:fs').readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
// ٣١ ديسمبر ٢٠٢٦: القرار بقى عبر SK.resolveStatusKey (مفتاح حالة واحد) بدل مقارنة نص مباشرة —
// نفس المعنى وأقوى (GATES-179). الفحص بقى على الاتنين.
ok(/ST\.LEDGER_CLIENT_COLLECT[\s\S]{0,300}resolveStatusKey\(r\.review\)\.key === 'approved'/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مصدر التحصيل قيود الدفتر المعتمدة (تعريف واحد — ST.LEDGER_CLIENT_COLLECT + مفتاح الحالة)');
ok(!/type='تحصيل من عميل'/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مفيش نص عربي حر في استعلام التحصيل');
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282241170): «مصنع» خرج من الإعفاء — الإعفاء = فئة شركة + توثيق ١٠٠٪.
ok(/cls === ST\.CLIENT_COMPANY && _ds && _ds\.pct === 100/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الإعفاء = شركة + توثيق ١٠٠٪ (قرار ٢٨ ديسمبر — «مصنع» خرج)');

console.log(fails ? `\n${fails} فشل` : '\nINDIVIDUAL-GATE-NEEDS-COLLECTION: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
