'use strict';
// UJ-EXPS-7 — تيست سلوكي: سداد المصروف كحركة مالية بأرقام.
const assert = require('node:assert');
const EP = require('./exppay.js');

const exp = { code: 'EX-100', amount: 5000, status: 'معتمد' };

// (١) مصروف من غير دفعات
let st = EP.compute(exp, []);
assert.strictEqual(st.paid, 0);
assert.strictEqual(st.remaining, 5000);
assert.strictEqual(st.status, 'غير مصروف');

// (٢) دفعة جزئية ٢٠٠٠
let pays = [{ amount: 2000, date: '2026-12-05', method: 'تحويل بنكي' }];
st = EP.compute(exp, pays);
assert.strictEqual(st.paid, 2000);
assert.strictEqual(st.remaining, 3000);
assert.strictEqual(st.status, 'مصروف جزئي');

// (٣) تكملة ٣٠٠٠ ⇒ مدفوع بالكامل
pays.push({ amount: 3000, date: '2026-12-20', method: 'كاش' });
st = EP.compute(exp, pays);
assert.strictEqual(st.paid, 5000);
assert.strictEqual(st.remaining, 0);
assert.strictEqual(st.status, 'مصروف');

// (٤) دفعة أكبر من المتبقي تترفض
const v = EP.validatePayment(exp, pays, { amount: 100, date: '2026-12-21', method: 'كاش' });
assert.strictEqual(v.ok, false);
assert.ok(/أكبر من المتبقي/.test(v.msg));

// (٥) دفعة على مصروف مش معتمد تترفض
const v2 = EP.validatePayment({ code: 'EX-101', amount: 1000, status: 'بانتظار الاعتماد' }, [], { amount: 100, date: '2026-12-21', method: 'كاش' });
assert.strictEqual(v2.ok, false);
assert.ok(/المعتمد بس/.test(v2.msg));

// (٦) دفعة سليمة على المتبقي بالظبط
const v3 = EP.validatePayment(exp, [{ amount: 2000 }], { amount: 3000, date: '2026-12-22', method: 'كاش', ref_no: 'R-9' });
assert.strictEqual(v3.ok, true);
assert.strictEqual(v3.value.amount, 3000);

// (٧) دفعة ملغية مايتحسبش
const st2 = EP.compute(exp, [{ amount: 2000 }, { amount: 3000, voided_at: '2026-12-23' }]);
assert.strictEqual(st2.paid, 2000);

console.log('✓ UJ-EXPS-7: دفعات/جزئي/كامل/رفض الزيادة/شرط الاعتماد/الإلغاء — كل الحالات عدّت');
