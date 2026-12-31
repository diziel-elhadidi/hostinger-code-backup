'use strict';
// test/money-final-model-1231.test.js — نموذج محمد النهائي (٣١ ديسمبر ٢٠٢٦، تليجرام 324833143 + توضيح main)
//   العميل بيدفع: مالك ٨٠٬٠٠٠ + تأمين ١٣٬٠٠٠ + ديزل ٨٬٠٠٠ = ١٠١٬٠٠٠ (مفيش سطر وكيل على العميل).
//   الوكيل = ٢٪ × حساب العربية = ١٬٦٠٠، وبيتخصم من ديزل ⇒ ديزل بعد الوكيل ٦٬٤٠٠ (منها إداري ٣٬٠٠٠ ⇒ صافي ٣٬٤٠٠).
//   node test/money-final-model-1231.test.js
const MR = require('../moneyrule');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const CFG = { owner: 0.80, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0, diesel: 0.08, ins_mode: 'percent', ins_off: false };

const s = MR.split(101000, 80000, { cfg: CFG, hasAgent: true });
ok(s.ok === true, 'split على ١٠١٬٠٠٠ اشتغل', s.code);
ok(s.base_b === 100000, 'الأساس B = ١٠٠٬٠٠٠', s.base_b);
ok(s.owner === 80000, 'المالك ٨٠٬٠٠٠ كامل (مفيش خصم منه)', s.owner);
ok(s.insurance_reserve === 13000, 'التأمين ١٣٬٠٠٠', s.insurance_reserve);
ok(s.agent === 1600, 'الوكيل ١٬٦٠٠ = ٢٪ × ٨٠٬٠٠٠ (حساب العربية)', s.agent);
ok(s.admin === 3000, 'الإداري ٣٬٠٠٠ (جوّه ديزل)', s.admin);
ok(s.diesel === 8000, 'حصة ديزل ٨٬٠٠٠ = ٨٪ × B', s.diesel);
ok(s.diesel_net === 3400, 'صافي ديزل بعد الإداري والوكيل = ٣٬٤٠٠', s.diesel_net);
ok(s.pre_vat === 101000, 'العميل بيدفع ١٠١٬٠٠٠', s.pre_vat);
ok(s.owner + s.insurance_reserve + s.diesel === 101000, 'الهوية: مالك + تأمين + ديزل = العميل', s.owner + s.insurance_reserve + s.diesel);

const b = MR.build(80000, { cfg: CFG, hasAgent: true });
ok(b.ok === true, 'build على ٨٠٬٠٠٠ اشتغل', b.code);
ok(b.pre_vat === 101000, 'build: العميل بيدفع ١٠١٬٠٠٠', b.pre_vat);
ok(b.owner === 80000 && b.insurance_reserve === 13000 && b.diesel === 8000 && b.agent === 1600 && b.admin === 3000 && b.commission_net === 3400,
  'build و split بيدّوا نفس الأرقام بالحرف',
  { b: { o: b.owner, i: b.insurance_reserve, d: b.diesel, a: b.agent, ad: b.admin, n: b.commission_net }, s: { o: s.owner, i: s.insurance_reserve, d: s.diesel, a: s.agent, ad: s.admin, n: s.diesel_net } });

// الوكيل مستحيل يطلع صفر لو على النقلة وكيل
ok(s.agent > 0, 'الوكيل مش صفر لما فيه وكيل', s.agent);
const noAgent = MR.split(100000, 80000, { cfg: CFG, hasAgent: false });
ok(noAgent.ok === true && noAgent.agent === 0, 'من غير وكيل: الوكيل صفر والباقي بيتحسب', { agent: noAgent.agent, pre: noAgent.pre_vat });

console.log(fail ? `\nFAILED — ✓${pass} ✗${fail}` : `\nOK — ✓${pass} ✗0`);
process.exit(fail ? 1 : 0);
