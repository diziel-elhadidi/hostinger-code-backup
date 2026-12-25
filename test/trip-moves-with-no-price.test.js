'use strict';
// TRIP-MOVES-WITH-NO-PRICE — بند 104 (مسار المحاسب والمراجع)
//   العيب: النقلة اللي سعر العميل عليها مش محسوب (c_rate فاضي ⇒ client_price = null) كانت **بتعدي**
//   البوابتين (التحميل والتحرك) لأن `NO_PRICE` كان بيرجع ok:true — يعني نقلة تتحرك وتتنفّذ
//   ومفيش سعر نحاسب عليه العميل، وتفضل بلا فاتورة لحد ما حد ياخد باله.
//   الإصلاح: «مفيش سعر» = البوابة مقفولة (نفس قاعدة «مش عارف = مقفول»)، برسالة تقول للناس تسجّل السعر.
//   node test/trip-moves-with-no-price.test.js
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

// ---- بدائل ----
const audits = [];
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => ({}), setSetting: () => {}, audit: (u, a, e, c, d) => audits.push({ a, c, d }), noTest: () => '', now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });
stub('../scope', { moneyBoss: () => false });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });

const ops = new Map([
  ['OP-NOPRICE', { code: 'OP-NOPRICE', status: 'تم التسليم', c_cur: 'جنيه', client_price: null, c_rate: '', c_amt: null, c_class: 'شركة', offer: 'OF-1' }],
  ['OP-OK', { code: 'OP-OK', status: 'تم التسليم', c_cur: 'جنيه', client_price: 10000, c_rate: 500, c_amt: 20, c_class: 'شركة', offer: 'OF-2' }],
]);
const comp = { maps: { ops }, R: { operations: Array.from(ops.values()) } };
stub('../compute', { computeAll: () => comp, curOf: (c) => String(c || 'جنيه') });

delete process.env.LOAD_PAY_GATE_MODE;
delete process.env.MOVE_PAY_GATE_MODE;
const PG = require('../paygate');

// ١) بوابة التحميل: نقلة من غير سعر = مقفولة
const c1 = PG.check('OP-NOPRICE', comp);
ok(c1.ok === false, 'TRIP-MOVES-WITH-NO-PRICE: بوابة التحميل مقفولة على نقلة من غير سعر (ok=false)', JSON.stringify(c1));
same(c1.why, 'NO_PRICE', 'TRIP-MOVES-WITH-NO-PRICE: السبب NO_PRICE');

let thrown = null;
try { PG.guard('OP-NOPRICE', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { thrown = e; }
ok(!!thrown, 'TRIP-MOVES-WITH-NO-PRICE: الحارس بيرمي (مش بيعدي نقلة بلا سعر)');
ok(thrown && thrown.code === 'PAY_GATE', 'TRIP-MOVES-WITH-NO-PRICE: كود الخطأ PAY_GATE', thrown && thrown.code);
ok(thrown && /سعر/.test(String(thrown.message || '')), 'TRIP-MOVES-WITH-NO-PRICE: الرسالة بتقول إن السعر ناقص', thrown && String(thrown.message).slice(0, 80));

// ٢) بوابة التحرك (الديبوزيت): نفس القاعدة
const c2 = PG.checkMove('OP-NOPRICE', comp);
ok(c2.ok === false, 'TRIP-MOVES-WITH-NO-PRICE: بوابة التحرك مقفولة على نقلة من غير سعر (ok=false)', JSON.stringify(c2));
same(c2.why, 'NO_PRICE', 'TRIP-MOVES-WITH-NO-PRICE: سبب بوابة التحرك NO_PRICE');
let thrown2 = null;
try { PG.guardMove('OP-NOPRICE', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { thrown2 = e; }
ok(thrown2 && thrown2.code === 'MOVE_PAY_GATE', 'TRIP-MOVES-WITH-NO-PRICE: حارس التحرك بيرمي MOVE_PAY_GATE', thrown2 && thrown2.code);
ok(thrown2 && /سعر/.test(String(thrown2.message || '')), 'TRIP-MOVES-WITH-NO-PRICE: رسالة التحرك بتقول إن السعر ناقص');

// ٣) مفيش كسر للنقلة المسعّرة: السعر موجود والتحصيل كامل ⇒ البوابة مفتوحة
const c3 = PG.check('OP-OK', comp);
ok(c3.why !== 'NO_PRICE', 'TRIP-MOVES-WITH-NO-PRICE: النقلة المسعّرة مبتتقفلش بسبب السعر (بتتحاسب على المستحق)', JSON.stringify(c3));

// ٤) وضع off لسه بيطفي الفحص بالكامل (مفيش تغيير في معنى off)
const dbStub = require.cache[require.resolve('../db')].exports;
const oldGet = dbStub.getSettings;
dbStub.getSettings = () => ({ load_pay_gate_mode: 'off' });
const c4 = PG.check('OP-NOPRICE', comp);
ok(c4.ok === true && c4.why === 'OFF', 'TRIP-MOVES-WITH-NO-PRICE: وضع off زي ما هو (إطفاء صريح)');
dbStub.getSettings = oldGet;

console.log(fails ? `\n${fails} فشل` : '\nTRIP-MOVES-WITH-NO-PRICE: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
