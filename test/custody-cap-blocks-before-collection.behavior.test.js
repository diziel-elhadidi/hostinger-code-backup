'use strict';
// ============================================================================
// test/custody-cap-blocks-before-collection.behavior.test.js
//   CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION (بند ٨١) — قرار محمد 217817210:
//   سقف العهدة = **الأقل** بين ٦٠٪ من أجرة النقلة والمتحصّل المعتمد من العميل،
//   ومفيش عهدة قبل تحصيل. اللي بيتقاس (قيمة): ok · why · cap · المبلغ المسموح.
//   الهارنس: test/_api-fixture.js (noServer — الموديول مش محتاج سيرفر)
//   node test/custody-cap-blocks-before-collection.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('custcap', { noServer: true });
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const CC = require('../custodycap');
const comp = { maps: { ops: new Map([['OP-1', { code: 'OP-1', client_price: 10000 }]]) } };
const deps = (paid) => ({ comp, paidFor: () => ({ collected: paid }) });

// ١) مفيش تحصيل ⇒ مفيش عهدة (حتى لو أقل من ٦٠٪)
const r1 = CC.check({ operation: 'OP-1', amount: 100, side: 'المورد فقط' }, deps(0));
ok(r1.ok === false && r1.cap === 0, 'من غير تحصيل: أي عهدة مرفوضة والسقف صفر', r1);
ok(r1.why === 'OVER_COLLECTED', 'السبب OVER_COLLECTED (السقف هو المتحصّل)', r1.why);

// ٢) السقف = الأقل بين ٦٠٪ والمتحصّل
const r2 = CC.check({ operation: 'OP-1', amount: 2000, side: 'المورد فقط' }, deps(2000));
ok(r2.ok === true && r2.cap === 2000, 'متحصّل ٢٠٠٠: عهدة ٢٠٠٠ بتعدي', r2);
const r3 = CC.check({ operation: 'OP-1', amount: 2001, side: 'المورد فقط' }, deps(2000));
ok(r3.ok === false && r3.why === 'OVER_COLLECTED', 'فوق المتحصّل بجنيه: مرفوضة', { ok: r3.ok, why: r3.why });

// ٣) المتحصّل أكبر من ٦٠٪ ⇒ السقف ٦٠٠٠ (٦٠٪ من ١٠٠٠٠)
const r4 = CC.check({ operation: 'OP-1', amount: 6000, side: 'العميل والمورد' }, deps(9000));
ok(r4.ok === true && r4.pctCap === 6000 && r4.cap === 6000, 'متحصّل ٩٠٠٠: السقف ٦٠٠٠ (٦٠٪)', { cap: r4.cap, pctCap: r4.pctCap });
const r5 = CC.check({ operation: 'OP-1', amount: 6001, side: 'العميل والمورد' }, deps(9000));
ok(r5.ok === false && r5.why === 'OVER_PCT', 'فوق ٦٠٪ بجنيه: مرفوضة بسبب النسبة', { ok: r5.ok, why: r5.why });

// ٤) العهدة اللي بتتخصم من العميل فقط = مش صرف ⇒ مفيش سقف
const r6 = CC.check({ operation: 'OP-1', amount: 50000, side: 'العميل فقط' }, deps(0));
ok(r6.ok === true && r6.why === 'NOT_A_PAYOUT', 'عهدة «العميل فقط» معفية من السقف', { ok: r6.ok, why: r6.why });

// ٥) «مش عارف» = مقفول: نقلة مش موجودة / سعر مش محسوب
const r7 = CC.check({ operation: 'OP-X', amount: 100, side: 'المورد فقط' }, deps(5000));
ok(r7.ok === false && r7.why === 'NO_OP', 'نقلة مش موجودة: مقفول', r7.why);
const compNoPrice = { maps: { ops: new Map([['OP-2', { code: 'OP-2', client_price: 0 }]]) } };
const r8 = CC.check({ operation: 'OP-2', amount: 100, side: 'المورد فقط' }, { comp: compNoPrice, paidFor: () => ({ collected: 5000 }) });
ok(r8.ok === false && r8.why === 'NO_PRICE', 'نقلة بلا سعر: مقفول', r8.why);
const r9 = (() => { try { CC.assert({ operation: 'OP-1', amount: 9999, side: 'المورد فقط' }, {}, deps(100)); return { thrown: false }; } catch (e) { return { thrown: true, status: e.status, code: e.code }; } })();
ok(r9.thrown === true && r9.status === 400 && r9.code === 'CUSTODY_CAP', 'assert بيرمي ٤٠٠ CUSTODY_CAP', r9);

console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
F.done();
process.exit(fail ? 1 : 0);
