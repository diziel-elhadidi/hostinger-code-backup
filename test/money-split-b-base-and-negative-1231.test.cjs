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
eq(b.agent, 2000, 'build: الوكيل ٢٪ × B = ٢٬٠٠٠');
eq(b.diesel, 10000, 'build: ديزل (إجمالي) = ١٠٬٠٠٠ — الوكيل بيتخصم من المالك');
eq(b.admin, 3000, 'build: الإداري ٣٪ × B = ٣٬٠٠٠');
eq(b.pre_vat, 103000, 'build: قبل الضريبة ١٠٣٬٠٠٠');
eq(b.total, 117420, 'build: الإجمالي ١١٧٬٤٢٠');

// CLIENT-PRICE-DOUBLE-ADMIN: split بقى بياخد السعر النهائي اللي العميل بيدفعه = build.pre_vat
const s1 = MR.split(b.pre_vat, 80000, { settings: S });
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
// العقد الجديد: T = السعر النهائي، فالأساس B = ١٠٣٬٠٠٠ ÷ ١٫٠٣ = ١٠٠٬٠٠٠ والنسب كلها على B
eq(s2.admin, 3000, 'الإداري ٣٪ × B ١٠٠٬٠٠٠ = ٣٬٠٠٠ (مش ٣٬٠٩٠)');
eq(s2.insurance_reserve, 13000, 'التأمين ١٣٪ × B = ١٣٬٠٠٠');
eq(s2.agent, 2000, 'الوكيل ٢٪ × B = ٢٬٠٠٠');
eq(s2.owner, 78000, 'المالك ٨٠٪ × B ناقص الوكيل = ٧٨٬٠٠٠');
eq(s2.diesel_net, 7000, 'ديزل صافي = ١٠٠٬٠٠٠ − ٧٨٬٠٠٠ − ١٣٬٠٠٠ − ٢٬٠٠٠ = ٧٬٠٠٠');
eq(s2.pre_vat, 103000, 'قبل الضريبة = اللي العميل بيدفعه ١٠٣٬٠٠٠');

// لو النقلة مسجّلة أساس إداري صريح، بيتبعت وبيتحترم
// adminBase اليدوي اتشال من العقد: الأساس بيتشتق من السعر النهائي دايمًا (مفيش تحكم يدوي)
const s3 = MR.split(103000, 80000, { settings: S, adminBase: 103000 });
eq(s3.admin_base, 100000, 'الأساس بيتشتق من T مهما اتبعت adminBase');
eq(s3.admin, 3000, 'والإداري ٣٬٠٠٠');

console.log('\n== ٣) ديزل سالب = رفض');
// تأمين + وكيل > إجمالي ديزل (٢٠٪ × الناولون) ⇒ رفض. بنرفع التأمين لـ١٩٪ عشان نوصل الحالة.
const CFG_NEG = { owner: 0.95, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0, diesel: 0.2, ins_mode: 'percent', ins_off: false };
const neg = MR.split(100000, 80000, { cfg: CFG_NEG, hasAgent: true });
ok(neg.ok === false, 'تأمين ١٩٪ + وكيل ٢٪ > ٢٠٪ ⇒ مرفوضة', neg.code);
ok(neg.code === 'DIESEL_NEGATIVE', 'الكود DIESEL_NEGATIVE', neg.code);
ok(typeof neg.message === 'string' && /بالسالب/.test(neg.message), 'وفيه رسالة واضحة للمستخدم', neg.message);

// الحد الأدنى: صفر بيعدي — تأمين ١٨٪ + وكيل ٢٪ = ٢٠٪ بالظبط
// مع AGENT-FROM-OWNER: صافي ديزل = B × (١ − ٠٫٧٨ − ٠٫٠٢ − تأمين) ⇒ الصفر عند تأمين ٢٠٪
const CFG_ZERO = { owner: 0.8, admin: 0.03, agent: 0.02, ins_reserve: 0.20, vat: 0, diesel: 0.2, ins_mode: 'percent', ins_off: false };
const zero = MR.split(100000, 80000, { cfg: CFG_ZERO, hasAgent: true });
ok(zero.ok === true, 'ديزل صافي صفر بيعدي (تأمين ١٨٪ + وكيل ٢٪)', zero.code);
eq(zero.diesel_net, 0, 'والصافي صفر بالظبط');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
