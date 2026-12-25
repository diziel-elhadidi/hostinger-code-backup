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
const ledRows = [{ operation: 'OP-PAID', offer: 'OF-OP-PAID', net: 1000, currency: 'جنيه' }];   // تحصيل معتمد على النقلة المدفوعة بس
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => ledRows.slice(), run: () => ({}) }), exec: () => {} },
  getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });          // العربون ١٠٪ — من paysched (مصدر واحد)
stub('../scope', { moneyBoss: () => false });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });
const op = (code, cls, collected) => ({ code, status: 'تحت التشغيل', c_cur: 'جنيه', client_price: 10000, c_rate: 500, c_amt: 20, c_class: cls, offer: 'OF-' + code, collected });
const ops = new Map([
  ['OP-IND', op('OP-IND', 'فرد', 0)],
  ['OP-CO', op('OP-CO', 'شركة', 0)],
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
eq(ind.required, 1000, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: العربون المطلوب = ١٠٪ من ١٠٠٠٠ = ١٠٠٠');
eq(ind.missing, 1000, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الناقص = ١٠٠٠');
let th = null; try { PG.guardMove('OP-IND', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { th = e; }
ok(th && th.code === 'MOVE_PAY_GATE', 'INDIVIDUAL-GATE-NEEDS-COLLECTION: حارس التحرك بيرمي MOVE_PAY_GATE للفرد');

// ٢) الشركة: إعفاء صريح (قرار محمد ٢٠٢٦/١٢/٠٧٠)
const co = PG.checkMove('OP-CO', comp);
ok(co.ok === true, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الشركة معفية من العربون (قرار محمد)');
same(co.why, 'CLIENT_EXEMPT', 'INDIVIDUAL-GATE-NEEDS-COLLECTION: سبب الإعفاء CLIENT_EXEMPT');

// ٣) الفئة الفاضية: **بتدفع** — الفاضي مش إعفاء
const em = PG.checkMove('OP-EMPTY', comp);
ok(em.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: العميل بفئة فاضية بيدفع (الفاضي مش إعفاء)', JSON.stringify(em));
eq(em.required, 1000, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفئة الفاضية عربونها ١٠٠٠ زي الفرد');

// ٤) الفرد اللي دفع العربون: البوابة بتفتح
const paid = PG.checkMove('OP-PAID', comp);
ok(paid.ok === true, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفرد اللي عليه تحصيل معتمد ١٠٠٠ بيعدي', JSON.stringify(paid));

// ٥) المصدر: التحصيل من الدفتر المعتمد (نفس تعريف paygate الواحد) — مفيش تعريف تاني
const SRC = require('node:fs').readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok(/ST\.LEDGER_CLIENT_COLLECT[\s\S]{0,220}ST\.APPROVED/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مصدر التحصيل قيود الدفتر المعتمدة (تعريف واحد — ST.LEDGER_CLIENT_COLLECT + ST.APPROVED)');
ok(!/type='تحصيل من عميل'/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مفيش نص عربي حر في استعلام التحصيل');
ok(/EXEMPT_CLASSES = \['شركة', 'مصنع'\]/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الإعفاء مقصور على شركة/مصنع زي القرار');

console.log(fails ? `\n${fails} فشل` : '\nINDIVIDUAL-GATE-NEEDS-COLLECTION: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
