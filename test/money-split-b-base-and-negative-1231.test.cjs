'use strict';
// test/money-split-b-base-and-negative-1231.test.cjs — النموذج النهائي (٣١ ديسمبر ٢٠٢٦)
//   العميل ١٠١٬٠٠٠ = مالك ٨٠٬٠٠٠ + تأمين ١٣٬٠٠٠ + ديزل ٨٬٠٠٠ · الوكيل ١٬٦٠٠ من حساب العربية ويتخصم من ديزل.
//   build(سعر المالك) و split(السعر النهائي) لازم يدّوا نفس الأرقام — ومفيش adminBase يدوي.
//   node test/money-split-b-base-and-negative-1231.test.cjs
const MR = require('../moneyrule');
let pass = 0, fail = 0;
const eq = (got, want, label) => { if (Math.abs((+got || 0) - (+want || 0)) < 0.005) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + ' — ' + JSON.stringify({ got, want })); } };
const ok = (c, label, x) => { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const r2 = (x) => Math.round((+x || 0) * 100) / 100;

const CFG = { owner: 0.80, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0.14, diesel: 0.08, ins_mode: 'percent', ins_off: false };

console.log('== ١) build من سعر المالك ٨٠٬٠٠٠');
const b = MR.build(80000, { cfg: CFG, hasAgent: true });
ok(b.ok === true, 'build اشتغل', b.code);
eq(b.base_b, 100000, 'الأساس B = ١٠٠٬٠٠٠');
eq(b.owner, 80000, 'المالك ٨٠٬٠٠٠ كامل');
eq(b.insurance_reserve, 13000, 'التأمين ١٣٬٠٠٠');
eq(b.agent, 1600, 'الوكيل ١٬٦٠٠ = ٢٪ × حساب العربية');
eq(b.admin, 3000, 'الإداري ٣٬٠٠٠ جوّه ديزل');
eq(b.diesel, 8000, 'ديزل (إجمالي) ٨٬٠٠٠');
eq(b.commission_net, 3400, 'صافي ديزل = ٨٬٠٠٠ − ٣٬٠٠٠ − ١٬٦٠٠ = ٣٬٤٠٠');
eq(b.pre_vat, 101000, 'العميل بيدفع ١٠١٬٠٠٠');
eq(b.vat, 14140, 'الضريبة ١٤٪ = ١٤٬١٤٠');
eq(b.total, 115140, 'الإجمالي ١١٥٬١٤٠');
ok(b.closes === true, 'الإقفال true');

console.log('== ٢) split على نفس السعر النهائي ١٠١٬٠٠٠');
const s = MR.split(101000, 80000, { cfg: CFG, hasAgent: true });
ok(s.ok === true, 'split اشتغل', s.code);
eq(s.base_b, b.base_b, 'B زي build');
eq(s.owner, b.owner, 'المالك زي build');
eq(s.insurance_reserve, b.insurance_reserve, 'التأمين زي build');
eq(s.agent, b.agent, 'الوكيل زي build');
eq(s.admin, b.admin, 'الإداري زي build');
eq(s.diesel, b.diesel, 'ديزل زي build');
eq(s.diesel_net, b.commission_net, 'صافي ديزل زي build');
eq(s.pre_vat, b.pre_vat, 'قبل الضريبة زي build');
eq(s.owner + s.insurance_reserve + s.diesel, 101000, 'الهوية: مالك + تأمين + ديزل = العميل');

console.log('== ٣) adminBase اليدوي مابيتحترمش (الأساس بيتشتق)');
const s3 = MR.split(101000, 80000, { cfg: CFG, hasAgent: true, adminBase: 103000 });
eq(s3.admin_base, 100000, 'الأساس ١٠٠٬٠٠٠ مهما اتبعت adminBase');
eq(s3.admin, 3000, 'والإداري ٣٬٠٠٠');

console.log('== ٤) ديزل سالب = رفض في المسارين');
const CFG_NEG = Object.assign({}, CFG, { diesel: 0.02 });   // ٢٪ ديزل − ٣٪ إداري − وكيل ⇒ سالب
const negS = MR.split(98000, 80000, { cfg: CFG_NEG, hasAgent: true });
ok(negS.ok === false && negS.code === 'DIESEL_NEGATIVE', 'split بيرفض السالب بالكود', negS.code);
const negB = MR.build(80000, { cfg: CFG_NEG, hasAgent: true });
ok(negB.ok === false && negB.code === 'DIESEL_NEGATIVE', 'build بيرفض السالب بنفس الكود', negB.code);

console.log('== ٥) الصفر مش سالب: ديزل ٤٫٦٪ = إداري ٣٪ + وكيل ١٫٦٪ ⇒ صافي صفر ويعدّي');
const CFG_ZERO = Object.assign({}, CFG, { diesel: 0.046 });
const zero = MR.split(101000, 80000, { cfg: CFG_ZERO, hasAgent: true });
ok(zero.ok === true, 'الصفر بيعدّي (مش رفض)', zero.code);
eq(zero.diesel_net, 0, 'وصافي ديزل صفر بالظبط');

console.log(fail ? `\nFAILED — ✓${pass} ✗${fail}` : `\nOK — ✓${pass} ✗0`);
process.exit(fail ? 1 : 0);
