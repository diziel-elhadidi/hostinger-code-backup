'use strict';
// UJ-EXP-01 — العهدة في موقع التحميل: مبلغها وجانبها وملاحظتها في شاشة الإسناد.
// البند بيقول «جزئي»: المبلغ والجانب موجودين، والملاحظة كانت ناقصة في شاشة الإسناد.
const H = require('./_ujops');
const { D } = H.boot('exp01');
const M = require('../meta');
const CF = require('../custodyflow');
const t = H.harness();

const E = M.entities.custody;
const fld = (k) => (E.fields || []).find((f) => f.k === k) || null;

console.log('== سجل العهدة: الحقول الثلاثة ==');
t.ok('سجل العهدة فيه «المبلغ»', !!fld('amount') && fld('amount').t === 'money');
t.ok('سجل العهدة فيه «تُخصم من» (جانب الخصم)', !!fld('side'));
t.ok('سجل العهدة فيه «ملاحظات»', !!fld('notes') && fld('notes').t === 'textarea');
const sides = (M.FIXED && M.FIXED.custody_sides) || M.DEFAULT_LISTS.custody_sides || [];
t.ok('الجانب فيه التلاتة: العميل والمورد · المورد فقط · العميل فقط',
  ['العميل والمورد', 'المورد فقط', 'العميل فقط'].every((x) => sides.includes(x)), JSON.stringify(sides));
t.ok('المبلغ والجانب ما يتعدلوش بعد الحفظ (imm)', !!(fld('amount').imm && fld('side').imm));

console.log('== شاشة الإسناد: الحقول والتسجيل ==');
const app = H.read('public/app.js');
t.ok('شاشة الإسناد فيها خانة ملاحظة العهدة', /const cuNote = canCu \? h\('input'/.test(app));
t.ok('الملاحظة بتتبعت مع سجل العهدة (notes)', /notes: \(cuNote && cuNote\.value\.trim\(\)\) \|\| null/.test(app));
t.ok('الملاحظة ظاهرة في نفس صف المبلغ والجانب والطريقة', /h\('label', \{\}, 'ملاحظة العهدة'\), cuNote\)/.test(app));

console.log('== التخزين والقراءة ==');
const s = H.seed(D);
const cu = H.seedCustody(D, s, { amount: 7200, side: 'العميل فقط', notes: 'استلمها السواق من مندوب العميل في المخزن' });
const row = D.db.prepare('SELECT * FROM custody WHERE code=?').get(cu);
t.ok('العهدة اتسجلت بالمبلغ والجانب والملاحظة', !!row && +row.amount === 7200 && row.side === 'العميل فقط' && /مندوب العميل/.test(row.notes || ''));
const sum = CF.summary(s.op);
t.ok('ملخص العهدة بيرجّع المبلغ والجانب', !!sum.custody && +sum.custody.amount === 7200 && sum.custody.side === 'العميل فقط');
t.ok('العهدة داخلة بوابة التحرك كشرط أول', (sum.gate.conditions || []).some((c) => c.key === 'custody_record' && c.ok));

console.log('== الجانب بيفرق في الحساب ==');
const CFs = CF.custodyRows(s.op);
t.ok('العهدة السارية بتتقرا من سجلها (مصدر واحد)', CFs.length === 1 && CFs[0].code === cu);

t.done();
