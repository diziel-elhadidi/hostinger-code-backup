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
eq(b.diesel, 8000, 'build: ديزل ٨٪ × B = ٨٬٠٠٠');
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

console.log('\n== ٢) السعر اللي جاي أكبر مايحرّكش النسب');
const s2 = MR.split(103000, 80000, { settings: S });
ok(s2.ok === true, 'split على ١٠٣٬٠٠٠ اشتغل', s2.code);
eq(s2.admin, 3000, 'الإداري فضل ٣٬٠٠٠ — مش ٣٬٠٩٠');
eq(s2.insurance_reserve, 13000, 'التأمين فضل ١٣٬٠٠٠ — مش ١٣٬٣٩٠');
eq(s2.agent, 2000, 'الوكيل فضل ٢٬٠٠٠ — مش ٢٬٠٦٠');
eq(s2.diesel_net, 8000, 'والزيادة ٣٬٠٠٠ فوق القاعدة روحت لديزل: ٥٬٠٠٠ + ٣٬٠٠٠');
eq(s2.deviation, 3000, 'والفرق فوق القاعدة ٣٬٠٠٠ — وهو اللي روحت لديزل');

const s4 = MR.split(120000, 80000, { settings: S });
eq(s4.insurance_reserve, 13000, 'على ١٢٠٬٠٠٠ التأمين لسه ١٣٬٠٠٠');
eq(s4.agent, 2000, 'والوكيل لسه ٢٬٠٠٠');
eq(s4.diesel_net, 25000, 'والفرق كله لديزل: ٥٬٠٠٠ + ٢٠٬٠٠٠');

// لو النقلة مسجّلة أساس إداري صريح، بيتبعت وبيتحترم (سلوك قديم متعمّد)
const s3 = MR.split(103000, 80000, { settings: S, adminBase: 103000 });
eq(s3.admin_base, 103000, 'adminBase الصريح بيتحترم لما يتبعت بنفسه');
eq(s3.admin, 3090, 'وبيتحسب عليه');

console.log('\n== ٣) ديزل سالب = رفض');
const neg = MR.split(92000, 80000, { settings: S });
ok(neg.ok === false, 'نقلة تحت التكلفة مرفوضة', neg.code);
ok(neg.code === 'DIESEL_NEGATIVE', 'الكود DIESEL_NEGATIVE', neg.code);
eq(neg.diesel_net, -3000, 'الصافي السالب −٣٬٠٠٠ ظاهر في الرفض');
eq(neg.shortfall, 3000, 'والناقص ٣٬٠٠٠ مذكور');
ok(typeof neg.message === 'string' && /بالسالب/.test(neg.message), 'وفيه رسالة واضحة للمستخدم', neg.message);
ok(neg.total === undefined, 'ومفيش إجمالي محسوب على نقلة مرفوضة');

// الحد الأدنى: صفر بيعدي (٨٠٬٠٠٠ + تأمين ١٣٬٠٠٠ + وكيل ٢٬٠٠٠)
const zero = MR.split(95000, 80000, { settings: S });
ok(zero.ok === true, 'ديزل صافي صفر بيعدي (٩٥٬٠٠٠)', zero.code);
eq(zero.diesel_net, 0, 'والصافي صفر بالظبط');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
