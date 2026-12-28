'use strict';
// test/g4-UI-127.test.js — UI-127: فورم طلب العميل ما فيهوش حقول تشغيل/حسابات:
//   عهدة · «التصفية عند التفريغ» · رقم/صلاحية التصريح · أسطر مصروف بمبالغ.
// الفورم = startRequest في public/app.js (بيفتح من #/request).
const { src, fnBody, ok, done } = require('./_g4');
const A = src('public/app.js');
const form = fnBody(A, 'const requestForm = async (startStep) => {');
ok(!!form, 'requestForm (فورم طلب العميل) موجود');
const f = form || '';
const probes = [
  ['عهدة', /custody_amount/],
  ['التصفية عند التفريغ', /التصفية عند التفريغ/],
  ['رقم التصريح', /permit_no/],
  ['صلاحية التصريح', /permit_exp/],
  ['أسطر مصروف', /EXP_KINDS|addExpRow/],
];
for (const [lbl, re] of probes) ok(!re.test(f), 'UI-127 · الفورم مفيهوش ' + lbl);
done('UI-127');
