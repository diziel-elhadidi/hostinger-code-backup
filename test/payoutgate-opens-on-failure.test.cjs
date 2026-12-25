'use strict';
// ============================================================================
// test/payoutgate-opens-on-failure.test.cjs — PAYOUTGATE-OPENS-ON-FAILURE (مسار الفلوس)
//   القاعدة: بوابة صرف المورد بتقفل عند أي «مش عارف» — نقلة مش مقروءة، ملغاة، أو بلا مستحق.
//   الإصلاح: b07fe179 — payoutgate.check كانت بترجع ok:true على NO_OP و CANCELED و NO_AMOUNT،
//   يعني أي عطل في القراءة يفتح الصرف. بقت ok:false، وenforce بيرجّع رسالة مقفولة صريحة.
//   الدليل: على b07fe179^ الاختبار بيفشل، وعلى b07fe179 بيعدي.
//   node test/payoutgate-opens-on-failure.test.cjs
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };
stub('../setaudit', { noteSet: () => {}, noteFallback: () => {} });
stub('../gatefail', { throwGate: (where, e) => { const x = new Error('GATE_DATA_UNAVAILABLE: ' + where + ' — ' + (e && e.message)); x.code = 'GATE_DATA_UNAVAILABLE'; throw x; } });
stub('../compute', { computeAll: () => { throw new Error('compute exploded'); }, curOf: (c) => String(c || 'جنيه') });

const PG = require('../payoutgate');

// db مزيّف: كل استعلام بيرجّع اللي إحنا محدّدينه
function fakeDb(ops, ledger, trips) {
  return {
    db: {
      prepare(sql) {
        const s = String(sql);
        if (/FROM operations WHERE code=/.test(s)) return { get: (code) => ops[code] || null, all: () => [] };
        if (/FROM ledger/.test(s)) return { get: () => null, all: () => ledger || [] };
        if (/FROM operations WHERE offer=/.test(s)) return { get: () => null, all: () => trips || [] };
        return { get: () => null, all: () => [], run: () => ({}) };
      },
    },
    getSettings: () => ({ payout_gate_mode: 'block' }),
    setSetting: () => {},
    noTest: () => '',
  };
}

// ١) النقلة مش مقروءة ⇒ مقفولة
PG.setDb(fakeDb({}, [], []));
let r = PG.check('OP-GHOST');
ok(r && r.ok === false, 'PAYOUTGATE-OPENS-ON-FAILURE: نقلة مش مقروءة ⇒ البوابة مقفولة (مش مفتوحة)', r);
ok(r && r.why === 'NO_OP', 'PAYOUTGATE-OPENS-ON-FAILURE: السبب NO_OP', r && r.why);

// ٢) النقلة ملغاة ⇒ مقفولة
PG.setDb(fakeDb({ 'OP-CAN': { code: 'OP-CAN', status: 'ملغاة', sinv: 5000, s_cur: 'جنيه' } }, [], []));
r = PG.check('OP-CAN');
ok(r && r.ok === false, 'PAYOUTGATE-OPENS-ON-FAILURE: نقلة ملغاة ⇒ مقفولة', r);
ok(r && r.why === 'CANCELED', 'PAYOUTGATE-OPENS-ON-FAILURE: السبب CANCELED', r && r.why);

// ٣) مفيش مستحق مورد ⇒ مقفولة
PG.setDb(fakeDb({ 'OP-NOAMT': { code: 'OP-NOAMT', status: 'تحت التشغيل', sinv: 0, s_cur: 'جنيه' } }, [], []));
r = PG.check('OP-NOAMT');
ok(r && r.ok === false, 'PAYOUTGATE-OPENS-ON-FAILURE: مفيش مستحق ⇒ مقفولة', r);
ok(r && r.why === 'NO_AMOUNT', 'PAYOUTGATE-OPENS-ON-FAILURE: السبب NO_AMOUNT', r && r.why);

// ٤) النقلة المغطاة بتعدي عادي (مفيش قفل دايم)
PG.setDb(fakeDb({ 'OP-OK': { code: 'OP-OK', status: 'تحت التشغيل', sinv: 5000, s_cur: 'جنيه' } }, [{ operation: 'OP-OK', offer: 'OF-1', net: 9000, currency: 'جنيه' }], []));
r = PG.check('OP-OK');
ok(r && r.ok === true, 'PAYOUTGATE-OPENS-ON-FAILURE: النقلة المغطاة بتعدي (القفل مش دايم)', r);

// ٥) الحارس نفسه (enforce) بيرجّع رفض صريح مش تعدية صامتة
PG.setDb(fakeDb({}, [], []));
let e = null, er = null;
try { er = PG.enforce('OP-GHOST', { username: 'ops1', role: 'operations' }, {}); } catch (x) { e = x; }
ok((er && er.ok === false) || !!e, 'PAYOUTGATE-OPENS-ON-FAILURE: enforce على نقلة مش مقروءة ⇒ رفض صريح', er || (e && e.message));
const msg = (er && er.message) || (e && e.message) || '';
ok(/مقفول/.test(String(msg)), 'PAYOUTGATE-OPENS-ON-FAILURE: الرسالة بتقول إن البوابة مقفولة', String(msg).slice(0, 90));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
