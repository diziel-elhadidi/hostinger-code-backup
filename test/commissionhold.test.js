'use strict';
// ============================================================================
// حجز عمولة ديزل الأول — اختبار من غير سيرفر (SQLite في الذاكرة).
//   node test/commissionhold.test.js
// ============================================================================
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const mem = new DatabaseSync(':memory:');
let AUDITS = [];
const stub = (mod, exports) => {
  const p = require.resolve(path.join(__dirname, '..', mod));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), getSettings: () => ({}) });
stub('scope', { moneyBoss: (u) => !!(u && (u.role === 'admin' || (u.role === 'accountant' && u.lead))) });

const CH = require('../commissionhold');

let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (!cond) { fail++; console.log('x ' + label + (extra ? ' — ' + extra : '')); } else { pass++; console.log('ok ' + label); } };
const eq = (got, want, label) => ok(String(got) === String(want), label, 'متوقع ' + want + ' · طلع ' + got);
const throws = (fn, code, label) => {
  let e = null;
  try { fn(); } catch (x) { e = x; }
  if (!e) { fail++; console.log('x ' + label + ' — مفيش خطأ'); return; }
  if (code && e.code !== code) { fail++; console.log('x ' + label + ' — الكود ' + e.code + ' بدل ' + code); return; }
  pass++; console.log('ok ' + label + ' → ' + String(e.message).slice(0, 60) + '…');
};

console.log('— الفتح —');
{
  const r = CH.open('OP-1', 700, 'جنيه', { username: 'u1' });
  eq(r.due, 700, 'العمولة المستحقة ٧٠٠');
  eq(r.remaining, 700, 'كله لسه غير محجوز');
  ok(AUDITS.some((a) => a.a === 'commission_hold_open'), 'الفتح اتسجل');
  const d = CH.open('OP-1', 900, 'جنيه', { username: 'u1' });
  ok(d.duplicate === true, 'فتح تاني مابيغيّرش المبلغ');
  eq(CH.state('OP-1').due, 700, 'المستحق فضل ٧٠٠');
}

console.log('— الحجز —');
{
  const r = CH.reserve('OP-1', 1000, { username: 'u2' }, 'TX-1');
  eq(r.reserved, 700, 'اتحجزت العمولة كاملة (٧٠٠)');
  eq(r.remaining, 0, 'مفيش باقي عمولة');
  eq(r.owner_share, 300, 'المتاح لصاحب العربية ٣٠٠ من ١٠٠٠');
  ok(r.covered === true, 'العمولة اتغطت');
}
{
  const r = CH.reserve('OP-1', 500, { username: 'u2' }, 'TX-2');
  eq(r.reserved_now, 0, 'مفيش حجز زيادة');
  eq(r.owner_share, 500, 'الـ٥٠٠ كلهم لصاحب العربية');
}

console.log('— التحصيل الأقل من العمولة —');
{
  CH.open('OP-2', 700, 'جنيه', { username: 'u1' });
  const r = CH.reserve('OP-2', 400, { username: 'u2' });
  eq(r.reserved_now, 400, 'اتحجز ٤٠٠');
  eq(r.remaining, 300, 'فاضل ٣٠٠ عمولة');
  eq(r.owner_share, 0, 'صاحب العربية ياخد صفر');
  ok(r.covered === false, 'لسه مش مغطاة');
  const r2 = CH.reserve('OP-2', 500, { username: 'u2' });
  eq(r2.reserved_now, 300, 'التحصيل التاني كمّل العمولة (٣٠٠)');
  eq(r2.owner_share, 200, 'والباقي ٢٠٠ لصاحب العربية');
  ok(r2.covered === true, 'بقت مغطاة');
}

console.log('— المتاح لصاحب العربية —');
{
  const s = CH.ownerShare('OP-2', 100);
  eq(s.amount, 100, 'عمولة مغطاة: المبلغ كله لصاحب العربية');
  const t = CH.ownerShare('OP-3', 250);
  eq(t.amount, 250, 'مفيش حجز على النقلة: المبلغ كله');
}

console.log('— الإفراج —');
{
  throws(() => CH.release('OP-1', 100, { role: 'operations', username: 'op' }, 'سبب واضح وكامل'), 'FORBIDDEN', 'دور مش مالي مرفوض');
  throws(() => CH.release('OP-1', 100, { role: 'admin', username: 'boss' }, 'تم'), 'REASON', 'سبب قصير مرفوض');
  throws(() => CH.release('OP-1', 9999, { role: 'admin', username: 'boss' }, 'تنازل عن العمولة'), 'BAD_AMOUNT', 'مبلغ أكبر من المحجوز مرفوض');
  const r = CH.release('OP-1', 200, { role: 'admin', username: 'boss' }, 'تنازل جزئي معتمد');
  ok(r.ok === true, 'الإفراج عدّى');
  eq(r.state.released, 200, 'المفرج عنه ٢٠٠');
  eq(r.state.remaining, 0, 'المتبقي ٠ بعد الإفراج (المحجوز ٧٠٠ − ٢٠٠)');
  eq(r.state.reserved, 700, 'المحجوز زي ما هو');
  ok(AUDITS.some((a) => a.a === 'commission_hold_release'), 'الإفراج اتسجل');
}

console.log('— حالات حدّية —');
{
  throws(() => CH.reserve('OP-404', 100, { username: 'u' }), 'NO_HOLD', 'حجز على نقلة من غير حجز مفتوح');
  throws(() => CH.open('', 100, 'جنيه', { username: 'u' }), 'NO_OP', 'فتح من غير كود نقلة');
  throws(() => CH.open('OP-5', -5, 'جنيه', { username: 'u' }), 'BAD_DUE', 'عمولة سالبة مرفوضة');
  throws(() => CH.reserve('OP-2', 0, { username: 'u' }), 'BAD_AMOUNT', 'حجز بصفر مرفوض');
  const s = CH.state('OP-404');
  ok(s.exists === false, 'حالة نقلة من غير حجز');
}

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
