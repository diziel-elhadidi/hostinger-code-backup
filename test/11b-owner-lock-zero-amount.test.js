'use strict';
// test/11b-owner-lock-zero-amount.test.js — OWNER-LOCK-ZERO-AMOUNT (دفعة ١١-ب)
// العيب: لحظة التحميل كان بيتكتب قفل لحق صاحب العربية بالمبلغ الصافي حتى لو طلع صفر
// (سعر المورد مش مسجّل أو مساوي للخصومات). القفل بصفر مش خطأ في حد ذاته، بس بيخفي حساب اتكسر:
// بعد القفل guardPayout بيمنع أي صرف إلا باستثناء، فالمالك بيتقفل على صفر من غير ما حد ياخد باله.
// الإصلاح: مفيش قفل بصفر — بيتسجل في التدقيق ويرجع {ok:false, why:'ZERO_AMOUNT'}، والحساب يفضل مفتوح.
// (مش بنرمي خطأ: القفل مش بوابة تحميل، والتحميل ما يتوقفش.)
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const mem = new DatabaseSync(':memory:');
let AUDITS = [], COMP = null;
const stub = (mod, exports) => { const p = require.resolve(path.join(__dirname, '..', mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), getSettings: () => ({}) });
stub('compute', { computeAll: () => COMP, curOf: (v) => String(v || 'جنيه') });
stub('scope', { moneyBoss: (u) => !!(u && u.role === 'admin') });

const OL = require('../ownerlock');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const trip = (extra) => Object.assign({
  code: 'OP-1', status: 'تم التحميل', supplier: 'SP-1', _o1: 'OW-1', _o2: null,
  s_cur: 'جنيه', supplier_price: 8000, _sded: 500, qty: 10, s_rate: 800,
  s_road: 0, s_tip: 0, s_det: 0, s_overnight: 0, s_office: 0, s_custody: 0, s_short: 0, calc: 'بالوزن (طن)', s_calc: null,
}, extra || {});
const withTrip = (o) => { COMP = { maps: { ops: new Map([[o.code, o]]) }, R: { operations: [o] } }; return o; };

console.log('— صفر: سعر المورد مش مسجّل —');
AUDITS = []; withTrip(trip({ code: 'OP-Z1', supplier_price: 0, _sded: 0 }));
{
  const r = OL.lock('OP-Z1', { username: 'u1' });
  ok(r && r.ok === false && r.why === 'ZERO_AMOUNT', 'قفل بصفر → مرفوض بالسبب ZERO_AMOUNT', r);
  ok(OL.current('OP-Z1') === null, 'مفيش صف قفل اتكتب');
  ok(AUDITS.some((a) => a.a === 'owner_lock_skipped_zero' && a.c === 'OP-Z1'), 'المحاولة اتسجلت في التدقيق');
  let e = null; try { OL.guardPayout('OP-Z1', 100, { role: 'operations' }, {}); } catch (x) { e = x; }
  ok(e && e.code === 'OWNER_NOT_LOCKED', 'الحساب فضل مفتوح: الصرف بيرجع NO_LOCK مش «أكبر من المقفول»', e && e.code);
}

console.log('— صفر: الخصومات واكلة السعر —');
AUDITS = []; withTrip(trip({ code: 'OP-Z2', supplier_price: 500, _sded: 500 }));
{
  const r = OL.lock('OP-Z2', { username: 'u1' });
  ok(r && r.ok === false && r.why === 'ZERO_AMOUNT', 'الصافي صفر (سعر = خصومات) → مرفوض', r);
  ok(OL.current('OP-Z2') === null, 'مفيش صف قفل اتكتب');
}

console.log('— سليم: القفل زي ما هو —');
AUDITS = []; withTrip(trip({ code: 'OP-OK' }));
{
  const r = OL.lock('OP-OK', { username: 'u1' });
  ok(r && r.ok === true && r.amount === 7500, 'قفل ٧٥٠٠ زي الأول', r);
  ok(OL.current('OP-OK') && Number(OL.current('OP-OK').amount) === 7500, 'الصف اتكتب بالمبلغ الصح');
  ok(!AUDITS.some((a) => a.a === 'owner_lock_skipped_zero'), 'مفيش تسجيل تخطي في الحالة السليمة');
  const r2 = OL.lock('OP-OK', { username: 'u1' });
  ok(r2.ok === true && r2.duplicate === true, 'إعادة القفل idempotent زي الأول');
}

console.log('\n11b-owner-lock-zero-amount: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
