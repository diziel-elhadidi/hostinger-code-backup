'use strict';
// ============================================================================
// test/moneyrule-1229.test.js
// ٢٩ ديسمبر ٢٠٢٦ — قاعدة الفلوس (محمد، تلجرام 302502545 · 302517259 · 302537896 · 302538934):
//   سعر العربية المتفق = X ⇒ سعر العميل = X × ١٫٢٠ · **نصيب المالك = ٨٠٪ من X** (owner-net-80، قرار ٣١ ديسمبر)
//   من الفرق (٢٠٪): تأمينات محجوزة — نسبة ١٠٪ من سعر العربية **أو مبلغ ثابت بالجنيه** (insurance_mode) ·
//   وكيل ٢٪ من سعر العربية · والباقي عمولة ديزل
//   إداري ٣٪ فوق سعر العميل · ضريبة ١٤٪ على الإجمالي اللي فيه الإداري
//
// الحساب كله في moneyrule.js. التيست ده بيقيس الأرقام بالقرش، والحالات الحدّية، وإن مفيش نسبة
// مكتوبة في الكود (كلها من الإعدادات)، وإن نسخة العميل على البوليصة مفيهاش أي رقم داخلي.
//
//   node test/moneyrule-1229.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
const MR = require(path.join(ROOT, 'moneyrule'));
const RD = require(path.join(ROOT, 'ratedefaults'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(Math.abs(+a - +b) < 0.005, l, { got: a, want: b });
const r2 = MR.r2;

// الافتراضيات (المصدر الوحيد للأرقام) — قرار محمد ٢٩ ديسمبر
console.log('\n== الافتراضيات');
eq(RD.DEFAULT_CLIENT_MARKUP_PCT, 0.20, 'markup الافتراضي ٢٠٪');
eq(RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'تأمينات محجوزة ١٣٪ من سعر المورد (owner-net-80)');
eq(RD.DEFAULT_TRUCK_PCT, 0.80, 'نصيب المالك ٨٠٪ من سعر المورد (owner-net-80)');
eq(RD.DEFAULT_ADMIN_ON_TOP_PCT, 0.03, 'إداري ٣٪ فوق سعر العميل');
eq(RD.DEFAULT_AGENT_PCT, 0.02, 'وكيل ٢٪ من سعر العربية');
eq(RD.DEFAULT_VAT_RATE, 0.14, 'ضريبة ١٤٪');
const d = MR.cfg({}, {});
ok(d.markup === 0.20 && d.admin === 0.03 && d.agent === 0.02 && d.ins_reserve === 0.13 && d.vat === 0.14 && d.owner_pct === 0.80, 'cfg من إعدادات فاضية = الافتراضيات', d);

// ---------------------------------------------------------------------------
console.log('\n== ١) الحالة المرجعية: سعر العربية ١٦٬٤٠٠ (مثال محمد بالحرف)');
const ref = MR.build(16400, { hasAgent: true, cfg: { markup: 0.20, admin: 0.03, agent: 0.02, ins_reserve: 0.10, vat: 0.14, owner_pct: 0.80 } });
ok(ref.ok === true, 'الحساب اشتغل');
eq(ref.supplier, 16400.00, 'سعر المورد ١٦٬٤٠٠');
eq(ref.truck, 13120.00, 'نصيب المالك = ٨٠٪ من ١٦٬٤٠٠ = ١٣٬١٢٠');
eq(ref.diff, 6560.00, 'الفرق اللي بيتوزع = ١٩٬٦٨٠ − ١٣٬١٢٠ = ٦٬٥٦٠ (هامش ٣٬٢٨٠ + الـ٢٠٪ الباقية من المورد)');
eq(ref.client_price, 19680.00, 'سعر العميل = ١٩٬٦٨٠');
eq(ref.insurance_reserve, 1640.00, 'تأمينات محجوزة ١٠٪ من سعر العربية = ١٬٦٤٠');
eq(ref.agent, 328.00, 'وكيل ٢٪ من سعر العربية = ٣٢٨');
eq(ref.diesel, 4592.00, 'عمولة ديزل = الباقي = ٦٬٥٦٠ − ١٬٦٤٠ − ٣٢٨ = ٤٬٥٩٢');
eq(ref.admin, 590.40, 'إداري ٣٪ على ١٩٬٦٨٠ = ٥٩٠٫٤٠');
eq(ref.pre_vat, 20270.40, 'قبل الضريبة = ٢٠٬٢٧٠٫٤٠');
eq(ref.vat, 2837.86, 'ضريبة ١٤٪ = ٢٬٨٣٧٫٨٦');
eq(ref.total, 23108.26, 'إجمالي العميل = ٢٣٬١٠٨٫٢٦');
ok(ref.closes === true, 'المجموع بيقفل: المالك + تأمينات + وكيل + ديزل = سعر العميل', { closes: ref.closes });
eq(r2(ref.truck + ref.insurance_reserve + ref.agent + ref.diesel), ref.client_price, 'الإقفال بالقرش');
eq(ref.diesel_plus_admin, 5182.40, 'اللي ديزل بتقبضه فعلًا = ديزل ٤٬٥٩٢ + إداري ٥٩٠٫٤٠');

// ---------------------------------------------------------------------------
console.log('\n== ٢) نسب معدّلة: ٢٥٪ ربح · ٤٪ إداري · ٣٪ وكيل');
const alt = MR.build(16400, { hasAgent: true, cfg: { markup: 0.25, admin: 0.04, agent: 0.03, ins_reserve: 0.10, vat: 0.14, owner_pct: 0.80 } });
eq(alt.truck, 13120.00, 'نصيب المالك ١٣٬١٢٠');
eq(alt.diff, 7380.00, 'الفرق = ٢٠٬٥٠٠ − ١٣٬١٢٠ = ٧٬٣٨٠');
eq(alt.client_price, 20500.00, 'سعر العميل = ٢٠٬٥٠٠');
eq(alt.insurance_reserve, 1640.00, 'تأمينات ١٠٪ من ١٦٬٤٠٠ = ١٬٦٤٠');
eq(alt.agent, 492.00, 'وكيل ٣٪ من ١٦٬٤٠٠ = ٤٩٢');
eq(alt.diesel, 5248.00, 'ديزل = ٧٬٣٨٠ − ١٬٦٤٠ − ٤٩٢ = ٥٬٢٤٨');
eq(alt.admin, 820.00, 'إداري ٤٪ على ٢٠٬٥٠٠ = ٨٢٠');
eq(alt.pre_vat, 21320.00, 'قبل الضريبة = ٢١٬٣٢٠');
eq(alt.vat, 2984.80, 'ضريبة = ٢٬٩٨٤٫٨٠');
eq(alt.total, 24304.80, 'الإجمالي = ٢٤٬٣٠٤٫٨٠');
ok(alt.closes === true, 'الإقفال صح بالنسب المعدّلة');

// ---------------------------------------------------------------------------
console.log('\n== ٣) من غير وكيل: نصيب الوكيل يروح لديزل والعربية ماتتغيّرش');
const noAgent = MR.build(16400, { hasAgent: false, cfg: { markup: 0.20, admin: 0.03, agent: 0.02, ins_reserve: 0.10, vat: 0.14, owner_pct: 0.80 } });
eq(noAgent.agent, 0, 'الوكيل صفر');
eq(noAgent.truck, 13120.00, 'نصيب المالك ١٣٬١٢٠ زي ما هو');
eq(noAgent.insurance_reserve, 1640.00, 'التأمينات ١٬٦٤٠ زي ما هي');
eq(noAgent.diesel, 4920.00, 'ديزل = ٦٬٥٦٠ − ١٬٦٤٠ = ٤٬٩٢٠ (وكيل صفر)');
eq(noAgent.client_price, 19680.00, 'سعر العميل ما اتغيّرش');
ok(noAgent.warnings.some((w) => /مفيش وكيل/.test(w)), 'تحذير واضح إن مفيش وكيل والنصيب اتحوّل لديزل', noAgent.warnings);

// ---------------------------------------------------------------------------
console.log('\n== ٤) وكيل بس: مفيش حجز تأمينات — الوكيل هو الخصم الوحيد');
const agentOnly = MR.build(16400, { hasAgent: true, cfg: { markup: 0.20, admin: 0.03, agent: 0.02, ins_reserve: 0, vat: 0.14, owner_pct: 0.80 } });
eq(agentOnly.insurance_reserve, 0, 'التأمينات صفر');
eq(agentOnly.agent, 328.00, 'الوكيل ٣٢٨');
eq(agentOnly.diesel, 6232.00, 'ديزل = ٦٬٥٦٠ − ٣٢٨ = ٦٬٢٣٢ (مفيش تأمينات)');
ok(agentOnly.warnings.some((w) => /التأمينات المحجوزة صفر/.test(w)), 'تحذير إن مفيش حجز تأمينات', agentOnly.warnings);

// ---------------------------------------------------------------------------
console.log('\n== ٥) الإضافات مارّة: من غير markup ومن غير إداري');
const withExtras = MR.build(16400, { hasAgent: true, extras: 1500, cfg: { markup: 0.20, admin: 0.03, agent: 0.02, ins_reserve: 0.10, vat: 0.14, owner_pct: 0.80 } });
eq(withExtras.client_price, 19680.00, 'سعر العميل (أجر النقل) ١٩٬٦٨٠ — الإضافات برّه');
eq(withExtras.admin, 590.40, 'الإداري على أجر النقل بس — الإضافات مش في وعاءه');
eq(withExtras.pre_vat, 21770.40, 'قبل الضريبة = ١٩٬٦٨٠ + ٥٩٠٫٤٠ + ١٬٥٠٠');
eq(withExtras.vat, 3047.86, 'ضريبة ١٤٪ على ٢١٬٧٧٠٫٤٠ = ٣٬٠٤٧٫٨٦');
eq(withExtras.total, 24818.26, 'الإجمالي = ٢٤٬٨١٨٫٢٦');

// ---------------------------------------------------------------------------
console.log('\n== ٥-ب) وضع المبلغ الثابت: ٥٠٠ جنيه تأمينات على عربية ١٦٬٤٠٠');
const fixed = MR.build(16400, { hasAgent: true, cfg: { markup: .2, admin: .03, agent: .02, ins_reserve: .1, vat: .14, owner_pct: .8 }, settings: { insurance_mode: 'fixed', insurance_fixed_amount: 500 } });
ok(fixed.ok === true && fixed.insurance_mode === 'fixed', 'الوضع fixed اتفعّل', { mode: fixed.insurance_mode });
eq(fixed.truck, 13120.00, 'نصيب المالك ١٣٬١٢٠');
eq(fixed.diff, 6560.00, 'الفرق ٦٬٥٦٠');
eq(fixed.insurance_reserve, 500.00, 'التأمينات المحجوزة = المبلغ الثابت ٥٠٠');
eq(fixed.agent, 328.00, 'الوكيل ٣٢٨ زي ما هو');
eq(fixed.diesel, 5732.00, 'الباقي من الفرق لديزل = ٦٬٥٦٠ − ٥٠٠ − ٣٢٨ = ٥٬٧٣٢');
eq(fixed.client_price, 19680.00, 'سعر العميل ١٩٬٦٨٠ (ما اتغيّرش بالوضع)');
eq(fixed.admin, 590.40, 'الإداري ٥٩٠٫٤٠');
eq(fixed.vat, 2837.86, 'الضريبة ٢٬٨٣٧٫٨٦');
eq(fixed.total, 23108.26, 'إجمالي العميل ٢٣٬١٠٨٫٢٦');
ok(fixed.closes === true && r2(fixed.truck + fixed.insurance_reserve + fixed.agent + fixed.diesel) === fixed.client_price, 'الإقفال على صفر في وضع المبلغ الثابت');
ok(fixed.warnings.some((w) => /النسبة المتوقعة/.test(w)), 'تحذير إن عمولة ديزل مختلفة عن نسبة ٧٪ المتوقعة (الباقي هو الشغال)', fixed.warnings);

console.log('\n== ٥-ج) وضع المبلغ الثابت أكبر من الفرق: مرفوض بالتحذير مش بالسكوت');
const fixedBig = MR.build(16400, { hasAgent: true, cfg: { markup: .2, admin: .03, agent: .02, ins_reserve: .1, vat: .14, owner_pct: .8 }, settings: { insurance_mode: 'fixed', insurance_fixed_amount: 7000 } });
eq(fixedBig.diesel, -768.00, 'ديزل بالسالب = ٦٬٥٦٠ − ٧٬٠٠٠ − ٣٢٨');
ok(fixedBig.warnings.some((w) => /بالسالب/.test(w)), 'تحذير خسارة ديزل', fixedBig.warnings);
ok(fixedBig.closes === true, 'الإقفال لسه بيقفل على سعر العميل (الأرقام صادقة حتى لو خسارة)');

console.log('\n== ٥-د) الوضع الافتراضي percent لو مفيش إعداد');
const defMode = MR.build(16400, { hasAgent: true, cfg: { markup: .2, admin: .03, agent: .02, ins_reserve: .1, vat: .14, owner_pct: .8 }, settings: {} });
ok(defMode.insurance_mode === 'percent', 'من غير إعداد الوضع percent', defMode.insurance_mode);
eq(defMode.insurance_reserve, 1640.00, 'التأمينات ١٠٪ من ١٦٬٤٠٠ = ١٬٦٤٠');

// ---------------------------------------------------------------------------
console.log('\n== ٥-هـ) مثال محمد ٢٩ ديسمبر: مصاريف ٥٠٠ بسعرها + ضريبة عليها');
const ex500 = MR.build(16400, { hasAgent: true, extras: 500, cfg: { markup: .2, admin: .03, agent: .02, ins_reserve: .1, vat: .14, owner_pct: .8 }, settings: {} });
eq(ex500.client_price, 19680.00, 'سعر العميل ١٩٬٦٨٠ (المصاريف برّه — مفيش هامش ٢٠٪ عليها)');
eq(ex500.admin, 590.40, 'الإداري ٥٩٠٫٤٠ (على أجر النقل بس — المصاريف مش في وعاءه)');
eq(ex500.extras, 500.00, 'المصاريف ٥٠٠ بسعرها');
eq(ex500.pre_vat, 20770.40, 'قبل الضريبة = ١٩٬٦٨٠ + ٥٩٠٫٤٠ + ٥٠٠ = ٢٠٬٧٧٠٫٤٠');
eq(ex500.vat, 2907.86, 'ضريبة ١٤٪ على ٢٠٬٧٧٠٫٤٠ = ٢٬٩٠٧٫٨٦');
eq(ex500.total, 23678.26, 'الإجمالي = ٢٣٬٦٧٨٫٢٦');
ok(ex500.closes === true, 'الإقفال على صفر مع المصاريف');

// ---------------------------------------------------------------------------
console.log('\n== ٦) الإقفال على ٣٠ سعر مختلف (مفيش قرش بيضيع)');
let closes = 0, checked = 0;
for (let i = 1; i <= 30; i++) {
  const X = 1000 + i * 1373.27;
  const b = MR.build(X, { hasAgent: i % 3 !== 0, cfg: { markup: 0.20, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0.14, owner_pct: 0.80 } });
  checked++;
  if (b.closes && r2(b.truck + b.insurance_reserve + b.agent + b.diesel) === b.client_price) closes++;
}
ok(closes === checked, 'كل الـ٣٠ سعر بيسكروا على القرش', { closes, checked });

// ---------------------------------------------------------------------------
console.log('\n== ٧) سعر متفق عليه بالفعل: مايتغيّرش، والفرق عن القاعدة يبان');
const agreed = MR.split(50000, 46500, { hasAgent: true, cfg: { markup: 0.20, admin: 0.03, agent: 0.02, ins_reserve: 0.10, vat: 0.14, owner_pct: 0.80 } });
eq(agreed.client_price, 50000.00, 'سعر العميل المتفق عليه ٥٠٬٠٠٠ زي ما هو');
eq(agreed.truck, 37200.00, 'نصيب المالك = ٨٠٪ من ٤٦٬٥٠٠ = ٣٧٬٢٠٠');
eq(agreed.diff, 12800.00, 'الفرق الحقيقي = ٥٠٬٠٠٠ − ٣٧٬٢٠٠ = ١٢٬٨٠٠');
eq(agreed.rule_diff, 9300.00, 'القاعدة كانت تقول ٩٬٣٠٠');
eq(agreed.deviation, -5800.00, 'الانحراف −٥٬٨٠٠ (سعر أقل من القاعدة)');
eq(agreed.insurance_reserve, 4650.00, 'التأمينات ١٠٪ من سعر العربية ٤٦٬٥٠٠ = ٤٬٦٥٠');
eq(agreed.agent, 930.00, 'الوكيل ٢٪ من ٤٦٬٥٠٠ = ٩٣٠');
eq(agreed.diesel, 7220.00, 'ديزل = ١٢٬٨٠٠ − ٤٬٦٥٠ − ٩٣٠ = ٧٬٢٢٠');
ok(agreed.warnings.some((w) => /مش مطابق للقاعدة/.test(w)), 'تحذير انحراف عن القاعدة', agreed.warnings);
// سعر متفق أقل من كده: ديزل بيبقى بالسالب — التحذير لازم يظهر
const lossSplit = MR.split(40000, 46500, { hasAgent: true, cfg: { markup: 0.20, admin: 0.03, agent: 0.02, ins_reserve: 0.10, vat: 0.14, owner_pct: 0.80 } });
eq(lossSplit.diesel, -2780.00, 'سعر متفق ٤٠٬٠٠٠ على مورد ٤٦٬٥٠٠: ديزل = ٢٬٨٠٠ − ٤٬٦٥٠ − ٩٣٠ = −٢٬٧٨٠');
ok(lossSplit.warnings.some((w) => /بالسالب/.test(w)), 'تحذير خسارة ديزل على السعر المتفق المنخفض', lossSplit.warnings);

// ---------------------------------------------------------------------------
console.log('\n== ٧-ب) النقلة المرجعية بتاعة محمد (٣١ ديسمبر): مورد ٤٩٬٥٠٠ · عميل ٦١٬٥٠٠');
const REF31 = MR.split(61500, 49500, { hasAgent: true, cfg: { markup: 0.20, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0.14, owner_pct: 0.80 } });
eq(REF31.supplier, 49500.00, 'سعر المورد ٤٩٬٥٠٠');
eq(REF31.client_price, 61500.00, 'سعر العميل ٦١٬٥٠٠');
eq(REF31.truck, 39600.00, 'المالك ٨٠٪ = ٣٩٬٦٠٠');
eq(REF31.insurance_reserve, 6435.00, 'التأمين ١٣٪ = ٦٬٤٣٥');
eq(REF31.agent, 990.00, 'الوكيل ٢٪ = ٩٩٠');
eq(REF31.admin, 1845.00, 'الإداري ٣٪ على ٦١٬٥٠٠ = ١٬٨٤٥');
eq(r2(REF31.diesel + REF31.admin), 16320.00, 'ديزل = (٦١٬٥٠٠+١٬٨٤٥) − ٣٩٬٦٠٠ − ٦٬٤٣٥ − ٩٩٠ = ١٦٬٣٢٠');
eq(r2(REF31.truck + REF31.insurance_reserve + REF31.agent + REF31.diesel), REF31.client_price, 'الإقفال: مالك + تأمين + وكيل + ديزل = سعر العميل بالقرش');

// ---------------------------------------------------------------------------
console.log('\n== ٨) النسب من الإعدادات مش من الكود');
const custom = MR.build(10000, { hasAgent: true, settings: { client_markup_pct: 0.30, admin_fee_pct: 0.05, agent_commission_pct: 0.01, insurance_reserve_pct: 0.20, vat_rate: 0.10, truck_pct: 0.80 } });
eq(custom.truck, 8000.00, 'نصيب المالك ٨٠٪ من الإعدادات = ٨٬٠٠٠');
eq(custom.diff, 5000.00, 'الفرق = ١٣٬٠٠٠ − ٨٬٠٠٠ = ٥٬٠٠٠');
eq(custom.client_price, 13000.00, 'سعر العميل ١٣٬٠٠٠');
eq(custom.insurance_reserve, 2000.00, 'تأمينات ٢٠٪ من سعر العربية ١٠٬٠٠٠ = ٢٬٠٠٠');
eq(custom.agent, 100.00, 'وكيل ١٪ من ١٠٬٠٠٠ = ١٠٠');
eq(custom.diesel, 2900.00, 'ديزل = ٥٬٠٠٠ − ٢٬٠٠٠ − ١٠٠ = ٢٬٩٠٠');
eq(custom.admin, 650.00, 'إداري ٥٪ على ١٣٬٠٠٠ = ٦٥٠');
eq(custom.vat, 1365.00, 'ضريبة ١٠٪ على ١٣٬٦٥٠ = ١٬٣٦٥');
eq(custom.total, 15015.00, 'الإجمالي ١٥٬٠١٥');

// ---------------------------------------------------------------------------
console.log('\n== ٩) حالات مرفوضة');
const noPrice = MR.build(0, {});
ok(noPrice.ok === false && noPrice.code === 'NO_TRUCK_PRICE', 'من غير سعر عربية: مرفوض بصريح العبارة', noPrice);
const neg = MR.build(-5, {});
ok(neg.ok === false, 'سعر سالب مرفوض');

// ---------------------------------------------------------------------------
console.log('\n== ١٠) بوابات الكود: مفيش نسبة مكتوبة ولا رقم داخلي على نسخة العميل');
const mrSrc = fs.readFileSync(path.join(ROOT, 'moneyrule.js'), 'utf8');
const codeOnly = mrSrc.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');   // من غير التعليقات
ok(!/(0\.93|0\.13|0\.07|0\.18|0\.90)/.test(codeOnly), 'moneyrule.js مفيهوش نسبة قديمة مكتوبة (0.93 · 0.13 · 0.07 · 0.18 · 0.90)');
ok(!/(?<![0-9.])(0\.20|0\.03|0\.02|0\.10|0\.14)(?![0-9])/.test(codeOnly.replace(/DEFAULT_[A-Z_]+/g, '')), 'moneyrule.js مفيهوش نسب مكتوبة — كلها من ratedefaults/الإعدادات');

const bolSrc = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
ok(!/base \/ 0\.93/.test(bolSrc), 'bol.js: النولون القديم (السعر ÷ ٠٫٩٣) اتشال');
ok(/require\('\.\/moneyrule'\)/.test(bolSrc), 'bol.js بيقرا من moneyrule');
// نسخة العميل: القسم بتاع LAY === 'client' لازم مايشاورش على أي رقم داخلي
const clientBlock = (() => { const i = bolSrc.indexOf("if (LAY === 'client')"); return i < 0 ? '' : bolSrc.slice(i, bolSrc.indexOf("} else if (LAY === 'carrier')", i)); })();
ok(clientBlock.length > 200, 'قسم نسخة العميل موجود واتقرا');
ok(clientBlock && !/nawlon|admin3|M\.rule|insurance_reserve|diesel/.test(clientBlock), 'نسخة العميل مفيهاش نولون ولا إداري داخلي ولا تأمينات ولا عمولة ديزل');
ok(clientBlock && /M\.admin_client/.test(clientBlock), 'نسخة العميل بتطبع المصاريف الإدارية كسطر على العميل (عشان الإجمالي يقفل)');

const cpriceSrc = fs.readFileSync(path.join(ROOT, 'clientprice.js'), 'utf8');
ok(/require\('\.\/moneyrule'\)/.test(cpriceSrc), 'clientprice.js (الدالة الواحدة لسعر العميل) بتبني بالقاعدة');
const plSrc = fs.readFileSync(path.join(ROOT, 'pricelayer.js'), 'utf8');
ok(/insurance_reserve_pct/.test(plSrc), 'pricelayer: التأمينات من الفرق بقت من الإعدادات');
ok(/clientMarkupPct|insuranceReservePct/.test(plSrc), 'pricelayer: النسبتين الجديدتين لهم قارئ واحد');

const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/client_markup_pct/.test(srvSrc) && /insurance_reserve_pct/.test(srvSrc), 'الإعدادين الجديدين ليهم مسار كتابة في /api/settings (مالك فقط + تدقيق)');
ok(/client_markup_pct: require\('\.\/pricelayer'\)\.clientMarkupPct\(\)/.test(srvSrc), 'الإعدادين بيظهروا في قراءة الإعدادات');
ok(/insurance_mode/.test(srvSrc) && /insurance_fixed_amount/.test(srvSrc) && /diesel_commission_pct/.test(srvSrc), 'وضع التأمين ومبلغه ونسبة ديزل ليهم مسار كتابة (مالك فقط + أوديت)');
ok(/insurance_mode: require\('\.\/pricelayer'\)\.insuranceMode\(\)/.test(srvSrc), 'وضع التأمين ومبلغه بيظهروا في قراءة الإعدادات');

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
