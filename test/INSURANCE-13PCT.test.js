'use strict';
// INSURANCE-13PCT (٣٠ ديسمبر ٢٠٢٦ — قرار محمد): التأمين ١٣٪ من ناولون العربية، إعداد مش ثابت.
//   المثال المعتمد: بوليصة ١٠٬٠٠٠ على ناولون ١٠٬٠٠٠ = ١٬٣٠٠ (مش ١٬٠٤٠).
//   الأساس = سعر العربية (truck) مش سعر العميل ولا cost_budget، والتأمين بيدخل في closes زي v3.
//   node test/INSURANCE-13PCT.test.js
const MR = require('../moneyrule');
const RD = require('../ratedefaults');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const r2 = (v) => Math.round(v * 100) / 100;

// ١) الافتراضي ١٣٪ مش ١٠٪
ok(RD.DEFAULT_INSURANCE_RESERVE_PCT === 0.13, '١) الافتراضي ١٣٪', RD.DEFAULT_INSURANCE_RESERVE_PCT);

// ٢) المثال المعتمد: ناولون ١٠٬٠٠٠ → تأمين ١٬٣٠٠
const a = MR.build(10000, { hasAgent: true, settings: {} });
ok(a.ok !== false && a.insurance_reserve === 1300, '٢) ناولون ١٠٬٠٠٠ → تأمين ١٬٣٠٠ (الرقم اللي محمد اعتمده)', a.insurance_reserve);
ok(a.closes === true, '٣) closes = true على ١٠٬٠٠٠', a.closes);
ok(r2(a.truck + a.insurance_reserve + a.agent + a.diesel) === a.client_price, '٤) الإقفال بالقرش: العربية + تأمين + وكيل + ديزل = سعر العميل', r2(a.truck + a.insurance_reserve + a.agent + a.diesel));

// ٣) ناولون ٨٬٠٠٠ → ١٬٠٤٠
const b = MR.build(8000, { hasAgent: true, settings: {} });
ok(b.insurance_reserve === 1040, '٥) ناولون ٨٬٠٠٠ → تأمين ١٬٠٤٠', b.insurance_reserve);
ok(b.closes === true, '٦) closes = true على ٨٬٠٠٠', b.closes);

// ٤) الأساس = ناولون العربية مش سعر العميل
ok(a.insurance_reserve !== r2(a.client_price * 0.13), '٧) التأمين مش ١٣٪ من سعر العميل (كان هيبقى ١٬٥٦٠)', { ins: a.insurance_reserve, of_client: r2(a.client_price * 0.13) });

// ٥) النسبة إعداد: تغييرها بيغيّر الرقم من غير كود
const c = MR.build(10000, { hasAgent: true, settings: { insurance_reserve_pct: 0.10 } });
ok(c.insurance_reserve === 1000, '٨) نفس العربية بإعداد ١٠٪ → ١٬٠٠٠ (النسبة إعداد مش ثابت)', c.insurance_reserve);
const d = MR.build(20000, { hasAgent: true, settings: {} });
ok(d.insurance_reserve === 2600, '٩) ناولون ٢٠٬٠٠٠ → تأمين ٢٬٦٠٠', d.insurance_reserve);

// ٦) الجدول اللي محمد طلبه — من نفس المحرك
console.log('\n== الجدول: ناولون ٨٬٠٠٠ / ١٠٬٠٠٠ / ٢٠٬٠٠٠ (هامش ٢٠٪ · وكيل ٢٪ · إداري ٣٪) ==');
for (const x of [8000, 10000, 20000]) {
  const r = MR.build(x, { hasAgent: true, settings: {} });
  console.log([x, r.insurance_reserve, r.client_price, r.closes, r.agent, r.diesel, r.admin].join(' | '));
}
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
