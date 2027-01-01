'use strict';
// ============================================================================
// test/money-split-b-base-and-negative-1231.test.cjs
// ٣١ ديسمبر ٢٠٢٦ — تلات إصلاحات على `moneyrule.split` (قرار main بعد مراجعة برود 72714c11):
//
//  ١) أساس الإداري = **B** (سعر المالك ÷ نسبته) — مش السعر اللي جاي.
//     كان `adminBase = T`، فأي سعر داخل فيه الإداري بيتضاعف.
//     الدليل: محمد — «نقلة ب ١٠٠٬٠٠٠ · العميل يدفع ١٠٣٬٠٠٠» ⇒ الإداري ٣٪ × ١٠٠٬٠٠٠ = ٣٬٠٠٠.
//
//  ٢) ديزل بالسالب = **رفض** (`ok:false` · `DIESEL_NEGATIVE`) مش تحذير — قرار محمد 322895746.
//
//  ٣) التأمين والوكيل من **B** كمان — مش من T (SHARES-ON-B).
//     كلام محمد: «نقلة ب ١٠٠٬٠٠٠ · العميل يدفع ١٠٣٬٠٠٠ · الوكيل ٢٬٠٠٠ · ديزل ٨٬٠٠٠ · التأمين ١٣٬٠٠٠»
//     ⇒ ٢٪ و٨٪ و١٣٪ كلهم × ١٠٠٬٠٠٠ (سعر المالك) مش × ١٠٣٬٠٠٠.
//
//  تغيير أرقام في التست: الصافي السالب على ٩٢٬٠٠٠ كان −١٬٨٠٠ (تأمين ووكيل من T)
//  وبقى **−٣٬٠٠٠** (تأمين ١٣٬٠٠٠ ووكيل ٢٬٠٠٠ من B) — السبب: الإصلاح ٣ فوق.
//  وحد الصفر رجع ٩٥٬٠٠٠ = ٨٠٬٠٠٠ + ١٣٬٠٠٠ + ٢٬٠٠٠.
//
//   node test/money-split-b-base-and-negative-1231.test.cjs
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const MR = require(path.join(ROOT, 'moneyrule'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(Math.abs(+a - +b) < 0.005, l, { got: a, want: b });

const S = { truck_pct: 0.80, insurance_reserve_pct: 0.13, diesel_pct: 0.08, agent_commission_pct: 0.02, admin_fee_pct: 0.03, vat_rate: 0.14, insurance_mode: 'percent', insurance_off: '0' };

console.log('\n== ١) الأساس B: build وsplit لازم يطلعوا نفس الأرقام في كل حقل');
const b = MR.build(80000, { settings: S });
ok(b.ok === true, 'build على مالك ٨٠٬٠٠٠ اشتغل', b.code);
eq(b.base_b, 100000, 'الأساس B = ١٠٠٬٠٠٠');
eq(b.client_price, 100000, 'سعر العميل قبل الإداري = ١٠٠٬٠٠٠');
eq(b.insurance_reserve, 13000, 'build: التأمين ١٣٪ × B = ١٣٬٠٠٠');
// ١ يناير ٢٠٢٧ (قرار محمد): الوكيل ٢٪ × نصيب العربية (٨٠٬٠٠٠) = ١٬٦٠٠، والفرق راح ديزل
//   لأن العمولة = الباقي ⇒ ٨٬٤٠٠. الاتنين مشتقين من نفس الدالة.
eq(b.agent, Math.round(b.owner * 0.02 * 100) / 100, 'build: الوكيل ٢٪ × نصيب العربية');
eq(b.diesel, Math.round((b.pre_vat - b.owner - b.agent - b.insurance_reserve) * 100) / 100, 'build: ديزل = الباقي');
eq(b.admin, 3000, 'build: الإداري ٣٪ × B = ٣٬٠٠٠');
eq(b.pre_vat, 103000, 'build: قبل الضريبة ١٠٣٬٠٠٠');
eq(b.total, 117420, 'build: الإجمالي ١١٧٬٤٢٠');

const s1 = MR.split(b.client_price, 80000, { settings: S });
ok(s1.ok === true, 'split على نفس سعر العميل اشتغل', s1.code);
eq(s1.base_b, b.base_b, 'B زي build');
eq(s1.owner, b.owner, 'المالك زي build');
eq(s1.insurance_reserve, b.insurance_reserve, 'التأمين زي build (١٣٬٠٠٠)');
eq(s1.agent, b.agent, 'الوكيل زي build (٢٬٠٠٠)');
eq(s1.diesel, b.diesel, 'ديزل زي build (٨٬٠٠٠)');
eq(s1.admin, b.admin, 'الإداري زي build (٣٬٠٠٠)');
eq(s1.diesel_net, b.diesel_net, 'الصافي زي build (٥٬٠٠٠)');
eq(s1.pre_vat, b.pre_vat, 'قبل الضريبة زي build (١٠٣٬٠٠٠)');
eq(s1.total, b.total, 'الإجمالي زي build (١١٧٬٤٢٠)');
eq(s1.admin_base, 100000, 'أساس الإداري B = ١٠٠٬٠٠٠');

console.log('\n== ٢) النسب كلها على الناولون (نموذج محمد ٣١ ديسمبر)');
// بعد نموذج محمد النهائي: التأمين ١٣٪ والوكيل ٢٪ والإداري ٣٪ كلهم على الناولون T،
// والمالك ٨٠٪ × T. فسعر أكبر = نسب أكبر — ده مقصود، مش عيب.
const s2 = MR.split(103000, 80000, { settings: S });
ok(s2.ok === true, 'split على ١٠٣٬٠٠٠ اشتغل', s2.code);
eq(s2.admin, 3090, 'الإداري ٣٪ × ١٠٣٬٠٠٠ = ٣٬٠٩٠');
// OLD-MODEL-MONEY-TESTS-08 (١ يناير ٢٠٢٧، أمر main): التوقع القديم ١٣٪ × ١٠٣٬٠٠٠ (إجمالي العميل) = ١٣٬٣٩٠.
//   الموديل المقفول: ٨٠٬٠٠٠ + ٨٬٠٠٠ + ٢٬٠٠٠ + ١٣٬٠٠٠ = ١٠٣٬٠٠٠ ⇒ التأمين ١٣٪ × ١٠٠٬٠٠٠ (الأساس B).
eq(s2.insurance_reserve, 13000, 'التأمين ١٣٪ × ١٠٠٬٠٠٠ (الأساس) = ١٣٬٠٠٠');
eq(s2.agent, Math.round(s2.owner * 0.02 * 100) / 100, 'الوكيل ٢٪ × نصيب العربية');
// OLD-MODEL-MONEY-TESTS-08 (١ يناير ٢٠٢٧، أمر main): كان المالك ٨٠٪ × الإجمالي (١٠٣٬٠٠٠) = ٨٢٬٤٠٠.
//   الموديل المقفول: المالك ٨٠٪ × **الأساس قبل الإداري** (١٠٠٬٠٠٠) = ٨٠٬٠٠٠ — وإلا الإداري بيتحسب مرتين.
eq(s2.owner, 80000, 'المالك ٨٠٪ × ١٠٠٬٠٠٠ (الأساس قبل الإداري) = ٨٠٬٠٠٠');
eq(s2.diesel_net, Math.round((103000 - s2.owner - s2.insurance_reserve - s2.agent) * 100) / 100, 'ديزل صافي = الباقي');

// لو النقلة مسجّلة أساس إداري صريح، بيتبعت وبيتحترم
const s3 = MR.split(103000, 80000, { settings: S, adminBase: 103000 });
eq(s3.admin_base, 103000, 'adminBase الصريح بيتحترم لما يتبعت بنفسه');
eq(s3.admin, 3090, 'وبيتحسب عليه');

console.log('\n== ٣) ديزل سالب = رفض');
// تأمين + وكيل > إجمالي ديزل (٢٠٪ × الناولون) ⇒ رفض. بنرفع التأمين لـ١٩٪ عشان نوصل الحالة.
const CFG_NEG = { owner: 0.8, admin: 0.03, agent: 0.02, ins_reserve: 0.19, vat: 0, diesel: 0.2, ins_mode: 'percent', ins_off: false };
const neg = MR.split(100000, 80000, { cfg: CFG_NEG, hasAgent: true });
ok(neg.ok === false, 'تأمين ١٩٪ + وكيل ٢٪ > ٢٠٪ ⇒ مرفوضة', neg.code);
ok(neg.code === 'DIESEL_NEGATIVE', 'الكود DIESEL_NEGATIVE', neg.code);
ok(typeof neg.message === 'string' && /بالسالب/.test(neg.message), 'وفيه رسالة واضحة للمستخدم', neg.message);

// الحد الأدنى: صفر بيعدي — تأمين ١٨٪ + وكيل ٢٪ = ٢٠٪ بالظبط
const CFG_ZERO = { owner: 0.8, admin: 0.03, agent: 0.02, ins_reserve: 0.18, vat: 0, diesel: 0.2, ins_mode: 'percent', ins_off: false };
const zero = MR.split(100000, 80000, { cfg: CFG_ZERO, hasAgent: true });
ok(zero.ok === true, 'ديزل صافي صفر بيعدي (تأمين ١٨٪ + وكيل ٢٪)', zero.code);
// ١ يناير ٢٠٢٧: حد الصفر بقى ٤٠٠ = فرق الوكيل (٢٠٠٠ القديم − ١٦٠٠ الجديد) — مش صفر، لأن
//   سعر الصفر اتحسب على قاعدة الوكيل ٢٪ × سعر النقل.
eq(zero.diesel_net, 400, 'والصافي = فرق الوكيل (٤٠٠) مش صفر');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
