'use strict';
// test/moneyrule-b-base-1231.test.js — أساس B والنموذج النهائي (٣١ ديسمبر ٢٠٢٦)
//   B = سعر المالك ÷ نسبة المالك · مالك كامل · تأمين وإداري على B · ديزل = نسبة ديزل × B
//   · الوكيل = ٢٪ × حساب العربية ويتخصم من ديزل · العميل = مالك + تأمين + ديزل.
//   node test/moneyrule-b-base-1231.test.js
const MR = require('../moneyrule');
let pass = 0, fail = 0;
const eq = (got, want, label) => { if (Math.abs((+got || 0) - (+want || 0)) < 0.005) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + ' — ' + JSON.stringify({ got, want })); } };
const ok = (c, label, x) => { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const CFG = { owner: 0.80, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0.14, diesel: 0.08, ins_mode: 'percent', ins_off: false };

console.log('== أساس B');
const b = MR.build(80000, { cfg: CFG, hasAgent: true });
eq(b.base_b, 100000, 'B = ٨٠٬٠٠٠ ÷ ٠٫٨٠ = ١٠٠٬٠٠٠');
const b2 = MR.build(16400, { cfg: CFG, hasAgent: true });
eq(b2.base_b, 20500, 'B = ١٦٬٤٠٠ ÷ ٠٫٨٠ = ٢٠٬٥٠٠');
eq(b2.owner, 16400, 'المالك ١٦٬٤٠٠ كامل');
eq(b2.insurance_reserve, 2665, 'التأمين ١٣٪ × ٢٠٬٥٠٠ = ٢٬٦٦٥');
eq(b2.agent, 328, 'الوكيل ٢٪ × ١٦٬٤٠٠ = ٣٢٨');
eq(b2.admin, 615, 'الإداري ٣٪ × ٢٠٬٥٠٠ = ٦١٥');
eq(b2.diesel, 1640, 'ديزل ٨٪ × ٢٠٬٥٠٠ = ١٬٦٤٠');
eq(b2.commission_net, 697, 'صافي ديزل = ١٬٦٤٠ − ٦١٥ − ٣٢٨ = ٦٩٧');
eq(b2.pre_vat, 20705, 'العميل = ١٦٬٤٠٠ + ٢٬٦٦٥ + ١٬٦٤٠ = ٢٠٬٧٠٥');

console.log('== الوكيل من حساب العربية مش من ديزل');
eq(b.agent, 1600, 'الوكيل ٢٪ × ٨٠٬٠٠٠ = ١٬٦٠٠ (مش ٢٪ × B)');
eq(b.diesel_net, 3400, 'صافي ديزل ٣٬٤٠٠ = ٨٬٠٠٠ − ٣٬٠٠٠ − ١٬٦٠٠');

console.log('== الهوية والإقفال');
eq(b.owner + b.insurance_reserve + b.diesel, b.pre_vat, 'مالك + تأمين + ديزل = العميل');
ok(b.closes === true, 'closes = true');
eq(b.diesel, b.commission_net + b.admin + b.agent, 'ديزل = صافي + إداري + وكيل');

console.log('== الإضافات المارّة على العميل');
const ex = MR.build(80000, { cfg: CFG, hasAgent: true, extras: 500 });
eq(ex.pre_vat, 101500, 'إضافات ٥٠٠ بتتضاف على العميل من غير إداري');
eq(ex.owner, 80000, 'والمالك مايتغيّرش');

console.log('== من غير وكيل');
const na = MR.build(80000, { cfg: CFG, hasAgent: false });
eq(na.agent, 0, 'الوكيل صفر');
eq(na.owner, 80000, 'المالك ٨٠٬٠٠٠');
ok(na.pre_vat <= b.pre_vat, 'سعر العميل مايزيدش', { with: b.pre_vat, without: na.pre_vat });

console.log('== ديزل سالب = رفض');
const neg = MR.build(80000, { cfg: Object.assign({}, CFG, { diesel: 0.02 }), hasAgent: true });
ok(neg.ok === false && neg.code === 'DIESEL_NEGATIVE', 'build بيرفض السالب', neg.code);

console.log(fail ? `\nFAILED — ✓${pass} ✗${fail}` : `\nOK — ✓${pass} ✗0`);
process.exit(fail ? 1 : 0);
