'use strict';
// ============================================================================
// حارس الصرف على حق صاحب العربية — اختبار من غير سيرفر.
//   node test/ownerpayout.test.js
// القاعدة: مفيش فلوس تطلع على نقلة قبل ما حق صاحب العربية يتقفل، ومفيش صرف أكبر من المقفول.
// ============================================================================
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const mem = new DatabaseSync(':memory:');
let AUDITS = [], COMP = null;

const stub = (mod, exports) => {
  const p = require.resolve(path.join(__dirname, '..', mod));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), getSettings: () => ({}) });
stub('compute', { computeAll: () => COMP, curOf: (v) => String(v || 'جنيه') });
stub('scope', { moneyBoss: (u) => !!(u && (u.role === 'admin' || (u.role === 'accountant' && u.lead))) });

const OL = require('../ownerlock');

let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (!cond) { fail++; console.log('x ' + label + (extra ? ' — ' + extra : '')); } else { pass++; console.log('ok ' + label); } };
const eq = (got, want, label) => ok(String(got) === String(want), label, 'متوقع ' + want + ' · طلع ' + got);
const throws = (fn, code, label) => {
  let e = null; try { fn(); } catch (x) { e = x; }
  if (!e) { fail++; console.log('x ' + label + ' — مفيش خطأ'); return; }
  if (code && e.code !== code) { fail++; console.log('x ' + label + ' — الكود ' + e.code + ' بدل ' + code); return; }
  pass++; console.log('ok ' + label + ' → ' + String(e.message).slice(0, 70) + '…');
};

const trip = (extra) => Object.assign({
  code: 'OP-1', status: 'تم التحميل', supplier: 'SP-1', _o1: 'OW-1', _o2: null,
  s_cur: 'جنيه', supplier_price: 8000, _sded: 500, qty: 10, s_rate: 800,
  s_road: 0, s_tip: 0, s_det: 0, s_overnight: 0, s_office: 0, s_custody: 0, s_short: 0, calc: 'بالوزن (طن)', s_calc: null,
}, extra || {});
function withTrip(o) { COMP = { maps: { ops: new Map([[o.code, o]]) }, R: { operations: [o] } }; return o; }

const BOSS = { role: 'admin', username: 'boss' };
const ACC = { role: 'accountant', lead: true, username: 'acc' };
const OPS = { role: 'operations', username: 'op' };

console.log('— قبل القفل: مفيش صرف —');
withTrip(trip({ status: 'في الطريق' }));
{
  throws(() => OL.guardPayout('OP-1', 500, OPS, {}), 'OWNER_NOT_LOCKED', 'نقلة لسه ما اتحملتش → الصرف مرفوض');
  throws(() => OL.guardPayout('OP-1', 500, ACC, { owner_payout_override: 'تم' }), 'OWNER_NOT_LOCKED', 'مسؤول مالي بسبب قصير → مرفوض');
  throws(() => OL.guardPayout('OP-1', 500, OPS, { owner_payout_override: 'دفعة مقدمة معتمدة' }), 'OWNER_NOT_LOCKED', 'دور تشغيل بسبب → مرفوض');
  const r = OL.guardPayout('OP-1', 500, BOSS, { owner_payout_override: 'دفعة مقدمة معتمدة من المالك' });
  ok(r.ok === true && r.override === true && r.why === 'NO_LOCK', 'مسؤول مالي + سبب → يعدي باستثناء');
  ok(AUDITS.some((a) => a.a === 'owner_payout_override' && a.d && a.d.reason_kind === 'NO_LOCK'), 'الاستثناء اتسجل في التدقيق');
}

console.log('— بعد القفل: الصرف في حدود المقفول —');
withTrip(trip());
OL.lock('OP-1', { username: 'u1' });
{
  eq(OL.current('OP-1').amount, 7500, 'المقفول ٧٥٠٠');
  const r1 = OL.guardPayout('OP-1', 5000, OPS, {});
  ok(r1.ok === true && r1.locked === true, 'صرف ٥٠٠٠ جوه المقفول → يعدي');
  eq(r1.remaining, 2500, 'الباقي ٢٥٠٠');
  const r2 = OL.guardPayout('OP-1', 2500, OPS, {}, 5000);
  ok(r2.ok === true && r2.remaining === 0, 'اتصرف ٥٠٠٠ + ٢٥٠٠ = المقفول بالظبط → يعدي والباقي صفر');
  const r3 = OL.guardPayout('OP-1', 7500, OPS, {});
  ok(r3.ok === true, 'المبلغ المقفول كامل في دفعة واحدة → يعدي');
  ok(OL.guardPayout('OP-1', 7500.4, OPS, {}).ok === true, 'فرق نص جنيه تسامح → يعدي');
}

console.log('— الصرف الزيادة —');
{
  throws(() => OL.guardPayout('OP-1', 8000, OPS, {}), 'OWNER_PAYOUT_EXCEEDS', '٨٠٠٠ أكبر من ٧٥٠٠ → مرفوض');
  throws(() => OL.guardPayout('OP-1', 8000, ACC, { owner_payout_override: 'تم' }), 'OWNER_PAYOUT_EXCEEDS', 'مسؤول مالي بسبب قصير → مرفوض');
  throws(() => OL.guardPayout('OP-1', 8000, OPS, { owner_payout_override: 'تصحيح فرق وزن' }), 'OWNER_PAYOUT_EXCEEDS', 'دور تشغيل بسبب → مرفوض');
  const r = OL.guardPayout('OP-1', 8000, BOSS, { owner_payout_override: 'تصحيح فرق وزن بعد القفل' });
  ok(r.ok === true && r.override === true && r.why === 'EXCEEDS', 'مسؤول مالي + سبب → يعدي باستثناء');
  ok(AUDITS.some((a) => a.a === 'owner_payout_override' && a.d && a.d.reason_kind === 'EXCEEDS'), 'الاستثناء اتسجل');
}

console.log('— التراكم على نفس النقلة —');
{
  const r = OL.guardPayout('OP-1', 1000, OPS, {}, 6000);
  ok(r.ok === true && r.paid === 7000 && r.remaining === 500, 'اتصرف ٦٠٠٠ + ١٠٠٠ = ٧٠٠٠ → يعدي والباقي ٥٠٠');
  throws(() => OL.guardPayout('OP-1', 2000, OPS, {}, 6000), 'OWNER_PAYOUT_EXCEEDS', '٦٠٠٠ + ٢٠٠٠ = ٨٠٠٠ → مرفوض');
  throws(() => OL.guardPayout('OP-1', 1, OPS, {}, 7500), 'OWNER_PAYOUT_EXCEEDS', 'المقفول اتصرف كله → أي زيادة مرفوضة');
}

console.log('— حالات مش في النطاق —');
{
  ok(OL.guardPayout('', 500, OPS, {}).ok === true, 'دفعة على أمر شغل من غير نقلة → مفيش منع');
  ok(OL.guardPayout('OP-1', 0, OPS, {}).ok === true, 'مبلغ صفر → مفيش منع');
  ok(OL.guardPayout('OP-1', -50, OPS, {}).ok === true, 'مبلغ سالب → مفيش منع');
}
withTrip(trip({ code: 'OP-9', status: 'ملغاة' }));
{
  ok(OL.current('OP-9') === null, 'نقلة ملغاة → مفيش قفل');
  throws(() => OL.guardPayout('OP-9', 100, OPS, {}), 'OWNER_NOT_LOCKED', 'نقلة ملغاة من غير قفل → الصرف مرفوض');
}

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
