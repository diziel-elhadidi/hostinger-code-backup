'use strict';
// ============================================================================
// فحص سلامة مسار الفلوس — اختبار من غير سيرفر ومن غير قاعدة.
//   node test/moneyaudit.test.js
// ============================================================================
const path = require('node:path');
const stub = (mod, exports) => {
  const p = require.resolve(path.join(__dirname, '..', mod));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
stub('db', { db: { prepare: () => ({ get: () => null, all: () => [] }) }, audit: () => {}, getSettings: () => ({}) });
stub('compute', { computeAll: () => ({ R: { operations: [], ledger: [] } }), curOf: (v) => String(v || 'جنيه') });

const MA = require('../moneyaudit');

let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (!cond) { fail++; console.log('x ' + label + (extra ? ' — ' + extra : '')); } else { pass++; console.log('ok ' + label); } };
const eq = (got, want, label) => ok(String(got) === String(want), label, 'متوقع ' + want + ' · طلع ' + got);

const op = (code, extra) => Object.assign({ code, status: 'تم التحميل', sinv: 7500, c_cur: 'جنيه' }, extra || {});
const led = (code, extra) => Object.assign({ code, type: 'تحصيل من عميل', operation: 'OP-1', review: 'معتمد', net: 1000, void: '' }, extra || {});

function fake(paidMap, lockMap, holdMap) {
  return {
    paygate: { check: (code) => ({ ok: paidMap[code] !== false }) },
    ownerlock: { current: (code) => (lockMap[code] || null) },
    commissionhold: { state: (code) => (holdMap[code] ? { exists: true } : { exists: false }) },
  };
}
const byKey = (r, k) => (r.checks.find((c) => c.key === k) || {}).count;

console.log('— بيانات سليمة —');
{
  const comp = { R: { operations: [op('OP-1')], ledger: [led('TX-1')] } };
  const r = MA.scan(comp, fake({}, { 'OP-1': { amount: 7500 } }, { 'OP-1': true }));
  ok(r.ok === true, 'مفيش خلل');
  eq(r.total, 0, 'الإجمالي صفر');
  eq(r.checks.length, 6, 'ستة فحوصات');
}

console.log('— تحميل من غير دفع —');
{
  const comp = { R: { operations: [op('OP-1'), op('OP-2')], ledger: [] } };
  const r = MA.scan(comp, fake({ 'OP-2': false }, { 'OP-1': { amount: 7500 }, 'OP-2': { amount: 7500 } }, {}));
  eq(byKey(r, 'load_unpaid'), 1, 'نقلة واحدة مش مدفوعة');
  eq(r.checks.find((c) => c.key === 'load_unpaid').samples[0], 'OP-2', 'الكود الصح في العينة');
}

console.log('— قفل صاحب العربية —');
{
  const comp = { R: { operations: [op('OP-1')], ledger: [] } };
  eq(byKey(MA.scan(comp, fake({}, {}, {})), 'owner_unlocked'), 1, 'نقلة محمّلة من غير قفل');
  const drift = MA.scan({ R: { operations: [op('OP-1', { sinv: 8000 })], ledger: [] } }, fake({}, { 'OP-1': { amount: 7500 } }, {}));
  eq(byKey(drift, 'owner_drift'), 1, 'المستحق اتحرك بعد القفل');
  const same = MA.scan({ R: { operations: [op('OP-1', { sinv: 7500.2 })], ledger: [] } }, fake({}, { 'OP-1': { amount: 7500 } }, {}));
  eq(byKey(same, 'owner_drift'), 0, 'فرق نص جنيه مش انحراف');
}

console.log('— حجز العمولة —');
{
  const comp = { R: { operations: [op('OP-1')], ledger: [led('TX-1')] } };
  eq(byKey(MA.scan(comp, fake({}, { 'OP-1': { amount: 7500 } }, {})), 'commission_unheld'), 1, 'تحصيل معتمد من غير حجز');
  eq(byKey(MA.scan(comp, fake({}, { 'OP-1': { amount: 7500 } }, { 'OP-1': true })), 'commission_unheld'), 0, 'بعد الحجز: نضيف');
  const notApproved = { R: { operations: [op('OP-1')], ledger: [led('TX-1', { review: 'بانتظار الاعتماد' })] } };
  eq(byKey(MA.scan(notApproved, fake({}, { 'OP-1': { amount: 7500 } }, {})), 'commission_unheld'), 0, 'قيد مش معتمد مش محسوب');
}

console.log('— صرف قبل التسليم —');
{
  const comp = { R: { operations: [op('OP-1', { status: 'في الطريق' })], ledger: [led('TX-9', { type: 'سداد لمورد', net: 500 })] } };
  eq(byKey(MA.scan(comp, fake({ 'OP-1': false }, { 'OP-1': { amount: 7500 } }, {})), 'pay_before_delivery'), 1, 'سداد على نقلة في الطريق');
  const after = { R: { operations: [op('OP-1', { status: 'تم التسليم' })], ledger: [led('TX-9', { type: 'سداد لمورد', net: 500 })] } };
  eq(byKey(MA.scan(after, fake({}, { 'OP-1': { amount: 7500 } }, {})), 'pay_before_delivery'), 0, 'بعد التسليم: نضيف');
}

console.log('— صرف من غير رقم نقلة —');
{
  const comp = { R: { operations: [op('OP-1')], ledger: [led('TX-9', { type: 'سداد لمورد', operation: null })] } };
  eq(byKey(MA.scan(comp, fake({}, { 'OP-1': { amount: 7500 } }, { 'OP-1': true })), 'pay_without_op'), 1, 'قيد من غير نقلة');
  const voided = { R: { operations: [op('OP-1')], ledger: [led('TX-9', { type: 'سداد لمورد', operation: null, void: 'نعم' })] } };
  eq(byKey(MA.scan(voided, fake({}, { 'OP-1': { amount: 7500 } }, { 'OP-1': true })), 'pay_without_op'), 0, 'قيد ملغي مش محسوب');
}

console.log('— الإجمالي —');
{
  const comp = { R: { operations: [op('OP-1'), op('OP-2', { status: 'في الطريق' })], ledger: [led('TX-1'), led('TX-2', { type: 'سداد لمورد', operation: null })] } };
  const r = MA.scan(comp, fake({ 'OP-2': false }, {}, {}));
  ok(r.ok === false, 'فيه خلل');
  ok(r.total >= 4, 'الإجمالي بيجمع كل الفحوصات', 'total=' + r.total);
  ok(typeof r.at === 'string' && r.at.length > 10, 'فيه وقت للفحص');
}

console.log('— المسار —');
{
  const run = async (role) => {
    let out = null;
    const send = (res, code, body) => { out = { code, body }; };
    const r = await MA.route({ res: {}, p: ['money-audit'], method: 'GET', u: role ? { role } : null, send, forbid: (m) => { throw new Error('FORBID:' + m); }, nf: () => { throw new Error('nf'); } });
    return { r, out };
  };
  (async () => {
    const a = await run('admin');
    ok(a.r === true && a.out.code === 200, 'المدير بيقرا الفحص');
    let denied = null;
    try { await run('driver'); } catch (e) { denied = e; }
    ok(!!denied && /FORBID/.test(denied.message), 'السواق ممنوع');
    const other = await MA.route({ res: {}, p: ['other'], method: 'GET', u: { role: 'admin' }, send: () => {}, forbid: () => {}, nf: () => { throw new Error('nf'); } });
    ok(other === false, 'مسار تاني بيرجع false (يسيب لغيره)');
    let notFound = null;
    try { await MA.route({ res: {}, p: ['money-audit', 'x'], method: 'GET', u: { role: 'admin' }, send: () => {}, forbid: () => {}, nf: () => { throw new Error('nf'); } }); } catch (e) { notFound = e; }
    ok(!!notFound, 'مسار جوه البوابة وغير معروف بيرجع مش موجود');
    console.log('\n' + pass + ' pass · ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  })();
}
