'use strict';
// ============================================================================
// بوابة الدفع قبل «تم التحميل» — اختبار من غير سيرفر ومن غير قاعدة حقيقية.
//   node test/paygate.test.js
// بيغطي: العتبة من paysched، التحصيل على النقلة، توزيع دفعات أمر الشغل،
//        الأوضاع (warn/block/off)، الاستثناء بمسؤول مالي، والحالات اللي بتعدي.
// ============================================================================
const path = require('node:path');

// ---- بدائل قاعدة البيانات والحساب والصلاحيات (بتتحقن في require.cache) ----
let SETTINGS = {}, LEDGER = [], AUDITS = [], COMP = null;
const stub = (mod, exports) => {
  const p = require.resolve(path.join(__dirname, '..', mod));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
stub('db', {
  getSettings: () => SETTINGS,
  db: { prepare: () => ({ all: () => LEDGER, get: () => ({ n: 0 }) }) },
  audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }),
});
stub('compute', { curOf: (v) => String(v || 'جنيه'), computeAll: () => COMP });
stub('scope', { moneyBoss: (u) => !!(u && (u.role === 'admin' || (u.role === 'accountant' && u.lead))) });

const PG = require('../paygate');
const PS = require('../paysched');

let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (!cond) { fail++; console.log('x ' + label + (extra ? ' — ' + extra : '')); } else { pass++; console.log('ok ' + label); } };
const eq = (got, want, label) => ok(String(got) === String(want), label, 'متوقع ' + want + ' · طلع ' + got);

const trip = (code, extra) => Object.assign({ code, offer: 'OF-1', status: 'جاري التنفيذ', c_cur: 'جنيه', client_price: 10000 }, extra || {});
function setup(trips, ledger, mode, settings) {
  SETTINGS = Object.assign({ load_pay_gate_mode: mode }, settings || {});
  LEDGER = ledger || []; AUDITS = [];
  COMP = { maps: { ops: new Map(trips.map((t) => [t.code, t])) }, R: { operations: trips } };
}

console.log('— العتبة من paysched —');
setup([trip('OP-1')], [], 'warn', { pay_sched_deposit: 10, pay_sched_after_load: 50, pay_sched_before_unload: 40 });
eq(PG.required(COMP, 'OP-1'), 6000, 'مستحق التحميل = (١٠+٥٠)٪ × ١٠٠٠٠');
{
  const r = PG.check('OP-1', COMP);
  eq(r.required, 6000, 'check: المستحق');
  eq(r.collected, 0, 'check: مفيش تحصيل');
  eq(r.missing, 6000, 'check: الناقص');
  ok(!r.ok, 'check: مش مكتمل');
}
// ملاحظة: paysched.pcts() بتعمل كاش ٣٠ ثانية، فتغيير الإعداد في نفس العملية مش بيأثر —
// وده مقصود في الإنتاج (الإعداد بيتقرا مرة كل ٣٠ ثانية). الاختبار بيثبت القيمة اللي اتقرت أول مرة.
eq(PG.required(COMP, 'OP-1'), 6000, 'العتبة ثابتة على اللي paysched قرأه (كاش ٣٠ ثانية)');

console.log('— التحصيل المعتمد —');
setup([trip('OP-1')], [{ operation: 'OP-1', offer: 'OF-1', net: 6000, currency: 'جنيه' }], 'warn');
ok(PG.check('OP-1', COMP).ok, 'تحصيل ٦٠٠٠ على النقلة = مكتمل');
setup([trip('OP-1')], [{ operation: 'OP-1', offer: 'OF-1', net: 6000, currency: 'دولار' }], 'warn');
eq(PG.check('OP-1', COMP).collected, 0, 'تحصيل بعملة تانية بيتجاهل');
setup([trip('OP-1'), trip('OP-2')], [{ operation: null, offer: 'OF-1', net: 4000, currency: 'جنيه' }], 'warn');
{
  const r = PG.check('OP-1', COMP);
  eq(r.offer_share, 2000, 'دفعة أمر الشغل بتتوزع بالنص على نقلتين متساويتين');
  eq(r.collected, 2000, 'نصيب النقلة من الدفعة');
}

console.log('— الأوضاع —');
setup([trip('OP-1')], [], 'warn');
{
  const r = PG.guard('OP-1', { role: 'driver', username: 'd' }, {});
  ok(r.warn === true, 'warn: بيسجل تحذير ومش بيمنع');
  eq(AUDITS.filter((a) => a.a === 'load_pay_gate_warn').length, 1, 'warn: قيد تدقيق واحد');
}
setup([trip('OP-1')], [], 'block');
{
  let err = null;
  try { PG.guard('OP-1', { role: 'driver', username: 'd' }, {}); } catch (e) { err = e; }
  ok(!!err, 'block: بيمنع');
  eq(err && err.status, 400, 'block: كود ٤٠٠');
  eq(err && err.code, 'PAY_GATE', 'block: كود البوابة');
  ok(/6,000/.test(err && err.message), 'block: الرسالة فيها المستحق');
}
setup([trip('OP-1')], [], 'off');
ok(PG.guard('OP-1', { role: 'admin', username: 'x' }, {}).ok === true, 'off: مفيش فحص');

console.log('— الاستثناء —');
setup([trip('OP-1')], [], 'block');
{
  const r = PG.guard('OP-1', { role: 'admin', username: 'boss' }, { pay_gate_override: 'موافقة مالك الشحنة على التحميل' });
  ok(r.override === true, 'مسؤول مالي + سبب: بيعدي');
  eq(AUDITS.filter((a) => a.a === 'load_pay_gate_override').length, 1, 'الاستثناء بيتسجل');
}
setup([trip('OP-1')], [], 'block');
{
  let err = null;
  try { PG.guard('OP-1', { role: 'admin', username: 'boss' }, { pay_gate_override: 'تم' }); } catch (e) { err = e; }
  ok(!!err, 'سبب قصير: مرفوض');
}
setup([trip('OP-1')], [], 'block');
{
  let err = null;
  try { PG.guard('OP-1', { role: 'operations', username: 'op' }, { pay_gate_override: 'سبب واضح وكامل' }); } catch (e) { err = e; }
  ok(!!err, 'غير مسؤول مالي: مرفوض حتى لو كتب سبب');
}

console.log('— حالات بتعدي —');
setup([trip('OP-1', { status: 'ملغاة' })], [], 'block');
eq(PG.guard('OP-1', { role: 'admin', username: 'x' }, {}).why, 'CANCELED', 'نقلة ملغاة');
setup([trip('OP-1', { client_price: 0 })], [], 'block');
eq(PG.guard('OP-1', { role: 'admin', username: 'x' }, {}).why, 'NO_PRICE', 'نقلة من غير سعر: مفيش منع');
setup([trip('OP-1')], [], 'block');
eq(PG.guard('OP-NOPE', { role: 'admin', username: 'x' }, {}).why, 'NO_OP', 'نقلة مش موجودة');

console.log('— النسب —');
{
  const p = PS.pcts();
  ok(Array.isArray(p) && p.length === 3 && p[0] + p[1] + p[2] === 100, 'paysched.pcts مجموعها ١٠٠', JSON.stringify(p));
}

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
