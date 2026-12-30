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
  ok(e && e.code === 'NO_SUPPLIER_PRICE', 'الصرف مرفوض بـNO_SUPPLIER_PRICE (مش «مفيش قفل» العادي)', e && e.code);
  ok(e && e.info && e.info.ok === false && e.info.why === 'NO_SUPPLIER_PRICE', 'الرد بيشيل {ok:false, why:NO_SUPPLIER_PRICE} للشاشة');
  ok(e && /سعر المورد مش مسجّل/.test(e.message), 'رسالة واضحة للشاشة');
  ok(AUDITS.some((a) => a.a === 'owner_payout_blocked_no_price'), 'محاولة الصرف اتسجلت في التدقيق');
  // الاستثناء المالي مايفتحش الحالة دي: مفيش صرف على مبلغ مش معروف
  let e2 = null; try { OL.guardPayout('OP-Z1', 100, { role: 'admin', username: 'boss' }, { owner_payout_override: 'دفعة مقدمة معتمدة من المالك' }); } catch (x) { e2 = x; }
  ok(e2 && e2.code === 'NO_SUPPLIER_PRICE', 'مسؤول مالي بسبب مكتوب → برضه مفيش صرف على مستحق غير معروف', e2 && e2.code);
}

console.log('— قفل قديم مكتوب بصفر والسعر اتسجل بعدين —');
AUDITS = []; withTrip(trip({ code: 'OP-Z3' }));
{
  mem.prepare("INSERT INTO owner_payables(operation,version,supplier_price,deductions,amount,status,currency,locked_at,locked_by,created_at,created_by) VALUES('OP-Z3',1,0,0,0,'مقفول','جنيه','2026-12-20T00:00:00Z','u1','2026-12-20T00:00:00Z','u1')").run();
  let e = null; try { OL.guardPayout('OP-Z3', 100, { role: 'admin', username: 'boss' }, { owner_payout_override: 'دفعة مقدمة معتمدة' }); } catch (x) { e = x; }
  ok(e && e.code === 'NO_SUPPLIER_PRICE', 'قفل بصفر موجود + سعر مسجّل → مفيش صرف لحد إعادة الفتح', e && e.code);
  ok(e && e.info && e.info.zero_lock === true, 'الرد بيقول إن السبب قفل بصفر');
}

console.log('— سعر مسجّل ومفيش قفل: الاستثناء القديم زي ما هو —');
AUDITS = []; withTrip(trip({ code: 'OP-N1', status: 'في الطريق' }));
{
  const r = OL.guardPayout('OP-N1', 500, { role: 'admin', username: 'boss' }, { owner_payout_override: 'دفعة مقدمة معتمدة من المالك' });
  ok(r && r.ok === true && r.why === 'NO_LOCK', 'سعر المورد مسجّل + سبب مكتوب → الاستثناء لسه شغال', r);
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
