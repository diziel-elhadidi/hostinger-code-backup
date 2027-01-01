'use strict';
// needs: empty-db
// UJ-EXP-01-2 — اعتماد الحسابات للعهدة: العهدة المعلّقة مش بتدخل حساب النقلة ولا الدفتر،
// وبعد الاعتماد بتدخل، والمرفوضة والملغاة لأ. (القاعدة في compute.js:335-337)
const H = require('./_ujops');
const { D } = H.boot('exp012');
const K = require('../compute');
const J = require('../journal');
const t = H.harness();

const s = H.seed(D);
// النقلة لازم تكون معتمدة (dueOfOp) عشان القيود تتحسب أصلًا — وإلا بنقيس حاجة تانية
D.db.prepare("UPDATE operations SET approval='معتمد' WHERE code=?").run(s.op); D.bump();
const custCode = H.code(D.insert('custody', {
  date: '2026-12-20', operation: s.op, side: 'العميل فقط', amount: 5000, method: 'نقدي',
  received_by: 'سواق تجربة', review: 'بانتظار الاعتماد',
}, 'test'));
const setReview = (v) => { D.db.prepare('UPDATE custody SET review=? WHERE code=?').run(v, custCode); D.bump(); };
const custEntries = () => J.build().filter((e) => e.kind === J.KIND.cust && e.operation === s.op);

console.log('== معلّقة: مفيش أثر مالي ==');
setReview('بانتظار الاعتماد');
let c = K.computeAll();
let row = (c.R.custody || []).find((x) => x.code === custCode);
t.ok(!!row && row.state === 'بانتظار الاعتماد', 'حالة العهدة «بانتظار الاعتماد»', row && row.state);
t.ok(!!row && row._on === false, 'العهدة المعلّقة مش داخلة الحساب (_on=false)', row && row._on);
t.ok(custEntries().length === 0, 'الدفتر مفيهوش قيد عهدة وهي معلّقة', String(custEntries().length));

console.log('== بعد اعتماد الحسابات ==');
setReview('معتمد');
c = K.computeAll();
row = (c.R.custody || []).find((x) => x.code === custCode);
t.ok(!!row && row.state === 'سارية', 'بعد الاعتماد الحالة «سارية»', row && row.state);
t.ok(!!row && row._on === true, 'العهدة المعتمدة داخلة الحساب', row && row._on);
const ce = custEntries();
t.ok(ce.length === 1, 'الدفتر فيه قيد عهدة واحد بعد الاعتماد', String(ce.length));
t.ok(ce.length === 1 && Math.abs(ce[0].lines.reduce((a, l) => a + (l.debit || 0), 0) - 5000) < 0.01, 'قيمة القيد = مبلغ العهدة', ce[0] && JSON.stringify(ce[0].lines));

console.log('== مرفوضة أو ملغاة: مفيش أثر ==');
setReview('مرفوضة');
c = K.computeAll();
row = (c.R.custody || []).find((x) => x.code === custCode);
t.ok(!!row && row._on === false, 'العهدة المرفوضة مش داخلة الحساب', row && row._on);
t.ok(custEntries().length === 0, 'الدفتر مفيهوش قيد للعهدة المرفوضة', String(custEntries().length));

t.done();
