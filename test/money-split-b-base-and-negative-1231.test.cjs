'use strict';
// ============================================================================
// test/money-split-b-base-and-negative-1231.test.cjs
// ٣١ ديسمبر ٢٠٢٦ — إصلاحين على `moneyrule.split` بس (قرار main بعد مراجعة برود 72714c11):
//
//  ١) أساس الإداري = **B** (سعر المالك ÷ نسبته) — مش السعر اللي جاي.
//     كان `adminBase = T`، فأي سعر داخل فيه الإداري بيتضاعف.
//     الدليل: محمد — «نقلة ب ١٠٠٬٠٠٠ · العميل يدفع ١٠٣٬٠٠٠» ⇒ الإداري ٣٪ × ١٠٠٬٠٠٠ = ٣٬٠٠٠.
//
//  ٢) ديزل بالسالب = **رفض** (`ok:false` · `DIESEL_NEGATIVE`) مش تحذير — قرار محمد 322895746.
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

console.log('\n== ١) أساس الإداري = B (سعر المالك)');
const b = MR.build(80000, { settings: S });
ok(b.ok === true, 'build على مالك ٨٠٬٠٠٠ اشتغل', b.code);
eq(b.base_b, 100000, 'الأساس B = ١٠٠٬٠٠٠');
eq(b.admin, 3000, 'build: الإداري ٣٪ × B = ٣٬٠٠٠');

const s1 = MR.split(100000, 80000, { settings: S });
ok(s1.ok === true, 'split على ١٠٠٬٠٠٠ اشتغل', s1.code);
eq(s1.admin, b.admin, 'نفس رقم build لنفس المدخل — الإداري ٣٬٠٠٠');
eq(s1.admin_base, 100000, 'وأساس الإداري B = ١٠٠٬٠٠٠');
eq(s1.pre_vat, b.pre_vat, 'وقبل الضريبة نفس الرقم');
eq(s1.total, b.total, 'والإجمالي نفس الرقم (١١٧٬٤٢٠)');

// الأساس مايتغيّرش لو السعر اللي جاي أكبر — ده كان العيب
const s2 = MR.split(103000, 80000, { settings: S });
ok(s2.ok === true, 'split على ١٠٣٬٠٠٠ اشتغل', s2.code);
eq(s2.admin, 3000, 'الإداري فضل ٣٬٠٠٠ (٣٪ × B) — مش ٣٬٠٩٠ (٣٪ × ١٠٣٬٠٠٠)');
eq(s2.admin_base, 100000, 'والأساس فضل B = ١٠٠٬٠٠٠');
ok(s2.admin !== 3090, 'مفيش تضاعف للإداري لما السعر يدخل فيه الإداري', s2.admin);

// لو النقلة مسجّلة أساس إداري صريح، بيتبعت وبيتحترم (سلوك قديم متعمّد)
const s3 = MR.split(103000, 80000, { settings: S, adminBase: 103000 });
eq(s3.admin_base, 103000, 'adminBase الصريح بيتحترم لما يتبعت بنفسه');
eq(s3.admin, 3090, 'وبيتحسب عليه');

console.log('\n== ٢) ديزل سالب = رفض');
const neg = MR.split(92000, 80000, { settings: S });
ok(neg.ok === false, 'نقلة تحت التكلفة مرفوضة', neg.code);
ok(neg.code === 'DIESEL_NEGATIVE', 'الكود DIESEL_NEGATIVE', neg.code);
eq(neg.diesel_net, -1800, 'الصافي السالب −١٬٨٠٠ ظاهر في الرفض');
eq(neg.shortfall, 1800, 'والناقص ١٬٨٠٠ مذكور');
ok(typeof neg.message === 'string' && /بالسالب/.test(neg.message), 'وفيه رسالة واضحة للمستخدم', neg.message);
ok(neg.total === undefined, 'ومفيش إجمالي محسوب على نقلة مرفوضة');

// الحد الأدنى: صفر بيعدي
// ٣١ ديسمبر ٢٠٢٦: على الفرع ده التأمين والوكيل لسه بيتحسبوا من السعر اللي جاي (T) مش من B —
//   فحد الصفر بيتحسب من نفس المعادلة بدل رقم مكتوب بإيد.
const _edgeT = Math.ceil(80000 / (1 - 0.13 - 0.02));
const zero = MR.split(_edgeT, 80000, { settings: S });
ok(zero.ok === true, 'ديزل صافي عند الحد الأدنى بيعدي (' + _edgeT + ')', zero.code);
ok(zero.diesel_net >= 0, 'والصافي مش سالب — ' + zero.diesel_net);

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
