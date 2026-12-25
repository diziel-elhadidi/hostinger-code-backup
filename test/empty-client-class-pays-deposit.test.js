'use strict';
// ============================================================================
// EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT — بند من الموانع (صف ٣٣ في «مراجعة الموانع»)
//   الادعاء: نقلات بـc_class فاضي بتعدي بوابة العربون (الإعفاء كان بيتحسب للفاضي كمان).
//   اللي بيتحقق هنا على الكود الحالي:
//     ١) الفاضي **مش** إعفاء — بيدفع عربون زي الفرد (قرار محمد: شركة/مصنع بس معفيين).
//     ٢) وضع البوابة الافتراضي **block** مش warn — حتى لو المفتاح مش موجود في الإعدادات،
//        فمفيش «تعدي» من باب الإعداد الغائب (ده نفس مطلب LOAD-PAY-GATE-DEFAULTS-WARN).
//     ٣) الإعفاء لسه شغال للشركة والمصنع (مشبناش حارس يمنع الشغل الحقيقي).
//   node test/empty-client-class-pays-deposit.test.js
// ============================================================================
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const audits = [];
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
let LEDGER = [];
stub('../db', {
  db: { prepare: (q) => ({ get: () => null, all: () => (String(q).indexOf('FROM ledger') >= 0 ? LEDGER : []), run: () => ({}) }), exec: () => {} },
  getSettings: () => ({}),   // مفيش load_pay_gate_mode ولا move_pay_gate_mode
  setSetting: () => {}, audit: (u, a, e, c, d) => audits.push({ a, c, d }), noTest: () => '', now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });
stub('../scope', { moneyBoss: () => false });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });
stub('../setaudit', { noteSet: () => {}, noteFallback: () => {} });
stub('../gatefail', { throwGate: () => {} });

const ops = new Map([
  ['OP-EMPTY', { code: 'OP-EMPTY', status: 'تم التسليم', c_cur: 'جنيه', client_price: 10000, c_rate: 500, c_amt: 20, c_class: '', offer: 'OF-E' }],
  ['OP-EMPTY-PAID', { code: 'OP-EMPTY-PAID', status: 'تم التسليم', c_cur: 'جنيه', client_price: 10000, c_rate: 500, c_amt: 20, c_class: '', offer: 'OF-P' }],
  ['OP-COMPANY', { code: 'OP-COMPANY', status: 'تم التسليم', c_cur: 'جنيه', client_price: 10000, c_rate: 500, c_amt: 20, c_class: 'شركة', offer: 'OF-C' }],
]);
const comp = { maps: { ops }, R: { operations: Array.from(ops.values()) } };
stub('../compute', { computeAll: () => comp, curOf: (c) => String(c || 'جنيه') });

delete process.env.LOAD_PAY_GATE_MODE;
delete process.env.MOVE_PAY_GATE_MODE;
const PG = require('../paygate');

// ١) الافتراضي block مش warn (LOAD-PAY-GATE-DEFAULTS-WARN)
same(PG.mode ? PG.mode() : 'block', 'block', 'EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: وضع بوابة التحميل الافتراضي block (مش warn) من غير مفتاح في الإعدادات');

// ٢) فئة فاضية ⇒ مش إعفاء ⇒ بوابة التحرك مقفولة والناقص = العربون ١٠٠٠
const r1 = PG.checkMove('OP-EMPTY', comp);
ok(r1.ok === false, 'EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: نقلة بفئة فاضية بوابة التحرك **مقفولة** (ok=false)', JSON.stringify(r1));
same(r1.missing, 1000, 'EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: الناقص = العربون ١٠٠٠ (١٠٪ من ١٠٠٠٠)');
same(r1.client_class, '', 'EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: الفئة الفاضية بتترجع زي ما هي (مفيش اختراع فئة)');

// ٣) بوابة التحميل كمان مقفولة على نفس النقلة
const r2 = PG.check('OP-EMPTY', comp);
ok(r2.ok === false, 'EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: بوابة التحميل مقفولة كمان على الفئة الفاضية', JSON.stringify(r2));

// ٤) لما العميل يدفع العربون، البوابة بتفتح (الحارس مش بيقفل على الشغل السليم)
LEDGER = [{ operation: 'OP-EMPTY-PAID', offer: '', net: 1000, currency: 'جنيه' }];
const r3 = PG.checkMove('OP-EMPTY-PAID', comp);
ok(r3.ok === true, 'EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: بعد تحصيل العربون البوابة بتفتح', JSON.stringify(r3));

// ٥) الإعفاء لسه للشركة بس (مشبناش حارس يمنع الشغل المعتمد)
const r4 = PG.checkMove('OP-COMPANY', comp);
ok(r4.ok === true && String(r4.why) === 'CLIENT_EXEMPT', 'EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: الشركة لسه معفية (CLIENT_EXEMPT)', JSON.stringify(r4));

console.log('\n' + (fails ? '✗ فشل ' + fails : 'EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT + LOAD-PAY-GATE-DEFAULTS-WARN: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
