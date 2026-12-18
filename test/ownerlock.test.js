'use strict';
// ============================================================================
// قفل حق صاحب العربية لحظة التحميل — اختبار من غير سيرفر.
//   node test/ownerlock.test.js
// بيستخدم قاعدة SQLite في الذاكرة (مش app.db) فبيختبر الـSQL نفسه كمان.
// ============================================================================
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const mem = new DatabaseSync(':memory:');
let AUDITS = [], COMP = null;

const stub = (mod, exports) => {
  const p = require.resolve(path.join(__dirname, '..', mod));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
stub('db', {
  db: mem,
  audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }),
  getSettings: () => ({}),
});
stub('compute', { computeAll: () => COMP, curOf: (v) => String(v || 'جنيه') });
stub('scope', { moneyBoss: (u) => !!(u && (u.role === 'admin' || (u.role === 'accountant' && u.lead))) });

const OL = require('../ownerlock');

let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (!cond) { fail++; console.log('x ' + label + (extra ? ' — ' + extra : '')); } else { pass++; console.log('ok ' + label); } };
const eq = (got, want, label) => ok(String(got) === String(want), label, 'متوقع ' + want + ' · طلع ' + got);
const throws = (fn, code, label) => {
  let e = null;
  try { fn(); } catch (x) { e = x; }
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

console.log('— القفل —');
withTrip(trip());
{
  const r = OL.lock('OP-1', { username: 'u1' });
  eq(r.version, 1, 'نسخة ١');
  eq(r.amount, 7500, 'المقفول = ٨٠٠٠ − ٥٠٠');
  eq(r.currency, 'جنيه', 'العملة');
  ok(AUDITS.some((a) => a.a === 'owner_lock'), 'اتسجل في التدقيق');
}
{
  const r = OL.lock('OP-1', { username: 'u1' });
  ok(r.duplicate === true, 'قفل تاني من غير فتح = مفيش صف جديد');
  eq(OL.current('OP-1').version, 1, 'لسه نسخة ١');
}

console.log('— منع التغيير —');
{
  throws(() => OL.guardChange('OP-1', ['s_rate'], { role: 'admin' }), 'OWNER_LOCKED', 'تغيير سعر المورد مرفوض');
  throws(() => OL.guardChange('OP-1', ['s_office'], { role: 'admin' }), 'OWNER_LOCKED', 'خصم المكتب مرفوض');
  throws(() => OL.guardChange('OP-1', ['tons'], { role: 'admin' }), 'OWNER_LOCKED', 'الكمية مرفوضة');
  ok(OL.guardChange('OP-1', ['notes'], { role: 'admin' }).ok === true, 'حقل مش مالي بيعدي');
  ok(OL.guardChange('OP-NONE', ['s_rate'], { role: 'admin' }).ok === true, 'نقلة مش مقفولة: مفيش منع');
}

console.log('— العرض لصاحب العربية —');
{
  const p = OL.payableOf('OP-1', 9999);
  eq(p.amount, 7500, 'بيتعرض المقفول مش المحسوب');
  ok(p.locked === true, 'علامة مقفول');
  const q = OL.payableOf('OP-2', 1234.5);
  eq(q.amount, 1234.5, 'نقلة مش مقفولة: المحسوب');
  ok(q.locked === false, 'علامة مش مقفول');
}

console.log('— إعادة الفتح —');
{
  throws(() => OL.reopen('OP-1', { role: 'operations', username: 'op' }, 'سبب واضح وكامل'), 'FORBIDDEN', 'دور مش مالي مرفوض');
  throws(() => OL.reopen('OP-1', { role: 'admin', username: 'boss' }, 'تم'), 'REASON', 'سبب قصير مرفوض');
  const r = OL.reopen('OP-1', { role: 'admin', username: 'boss' }, 'الكمية اتغيرت بعد الوزن');
  ok(r.ok === true, 'مسؤول مالي + سبب: عدّى');
  ok(AUDITS.some((a) => a.a === 'owner_lock_reopen'), 'إعادة الفتح اتسجلت');
  ok(OL.guardChange('OP-1', ['s_rate'], { role: 'admin' }).ok === true, 'بعد الفتح: التعديل بيعدي');
}
{
  const t = withTrip(trip({ supplier_price: 9000, _sded: 500 }));
  const r = OL.lock(t.code, { username: 'u2' });
  eq(r.version, 2, 'قفل جديد بنسخة ٢');
  eq(r.amount, 8500, 'المبلغ الجديد ٨٥٠٠');
  eq(OL.current('OP-1').version, 2, 'الساري هو نسخة ٢');
  const rows = mem.prepare("SELECT status, version FROM owner_payables WHERE operation='OP-1' ORDER BY version").all();
  eq(rows.length, 2, 'صفين: القديم مفتوح والجديد مقفول');
  eq(rows[0].status, 'مفتوح', 'القديم حالته مفتوح');
  eq(rows[1].status, 'مقفول', 'الجديد مقفول');
}

console.log('— حالات حدّية —');
{
  throws(() => OL.lock('OP-X', { username: 'u' }), 'OP_NOT_FOUND', 'نقلة مش موجودة');
  withTrip(trip({ code: 'OP-9', status: 'ملغاة' }));
  eq(OL.lock('OP-9', { username: 'u' }).why, 'CANCELED', 'نقلة ملغاة: مفيش قفل');
  throws(() => OL.reopen('OP-9', { role: 'admin', username: 'b' }, 'سبب واضح'), 'NO_LOCK', 'إعادة فتح من غير قفل مرفوضة');
}

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
