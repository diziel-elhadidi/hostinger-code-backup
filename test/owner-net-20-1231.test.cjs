// OWNER-NET-20 — الموديل المقفول (١ يناير ٢٠٢٧). التيست ده كان بيقيس قرار ٣١ ديسمبر ٢٠٢٦
//   (المالك = سعر العربية − ٢٠٪، والوكيل ٢٪ × السعر الكامل). القرار ده اتقفل بالموديل الجديد،
//   فالتوقعات القديمة اتنقلت لـ test/SKIP-legacy-owner-net-20.test.cjs — التاريخ محفوظ، والفحص ده
//   بقى يقيس اللي شغال:
//   المالك بياخد سعر العربية المسجّل زي ما هو · التأمين = ١٣٪ × الأساس B (B = سعر العربية ÷ نسبة المالك)
//   · الوكيل = ٢٪ × نصيب العربية · الإداري = ٣٪ × السعر · أي فرق بيروح نصيب ديزل وسعر العميل ما بيتغيّرش.
//   الأرقام: عربية ٨٠٬٠٠٠ ⇒ B ١٠٠٬٠٠٠ ⇒ مالك ٨٠٬٠٠٠ · تأمين ١٣٬٠٠٠ · وكيل ١٬٦٠٠ · ديزل ٨٬٤٠٠.
const H = require('./_evharness').boot('owner-net-20');
const D = H.D, PL = require('../pricelayer'), RD = require('../ratedefaults');
const assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
const C = 100000, S = 80000, FEE = 250;   // سعر عميل ١٠٠٬٠٠٠ · عربية ٨٠٬٠٠٠ · رسم بوليصة مار ٢٥٠

const d = PL.splitPrice(C, 'single', S, 0, null, { operation: 'OP-OWN', passThrough: FEE });
assert.ok(d.ok, 'القسمة رجعت — ' + (d.code || ''));
assert.strictEqual(r2(d.base_b), 100000, 'الأساس B = سعر العربية ÷ نسبة المالك (٨٠٬٠٠٠ ÷ ٠٫٨) — الفعلي ' + d.base_b);
assert.strictEqual(r2(d.owner_net), 80000, 'المالك = سعر العربية المسجّل زي ما هو — الفعلي ' + d.owner_net);
assert.strictEqual(r2(d.cost_budget), 80000, 'ونصيبه في القسمة ٨٠٬٠٠٠ — الفعلي ' + d.cost_budget);
assert.strictEqual(r2(d.insurance_reserved), 13000, 'التأمين = ١٣٪ × B (مش × سعر المورد) = ١٣٬٠٠٠ — الفعلي ' + d.insurance_reserved);
assert.strictEqual(r2(d.agent), 1600, 'الوكيل = ٢٪ × نصيب العربية = ١٬٦٠٠ (مش ٢٬٠٠٠) — الفعلي ' + d.agent);
assert.strictEqual(r2(d.admin), 3000, 'الإداري = ٣٪ × السعر = ٣٬٠٠٠ — الفعلي ' + d.admin);
assert.strictEqual(r2(d.commission_net), 5400, 'صافي ديزل بعد الإداري = ٥٬٤٠٠ — الفعلي ' + d.commission_net);
assert.strictEqual(r2(d.dizel_take), 8400, 'اللي ديزل بتقبضه = ٨٪ × B (٨٬٠٠٠) + فرق الوكيل (٤٠٠) — الفعلي ' + d.dizel_take);
assert.strictEqual(r2(d.pre_vat), 103250, 'قبل الضريبة = ١٠٣٬٢٥٠ (١٠٠٬٠٠٠ + إداري ٣٬٠٠٠ + رسم ٢٥٠) — الفعلي ' + d.pre_vat);
assert.strictEqual(r2(r2(d.owner_net) + r2(d.insurance_reserved) + r2(d.agent) + r2(d.commission_net) + r2(d.admin) + r2(d.pass_through)), r2(d.pre_vat),
  'الهوية: مالك + تأمين + وكيل + صافي ديزل + إداري + الرسم = قبل الضريبة');

// تجاوز التأمين لنقلة واحدة (١٠٪ بدل ١٣٪): القسط بينزل والفرق بيروح ديزل — المالك وسعر العميل ما بيتغيّروش
const ov = PL.splitPrice(C, 'single', S, 0, { insurance_reserve_pct: 0.10 }, { operation: 'OP-OVR', passThrough: FEE });
assert.ok(ov.ok, 'قسمة التجاوز رجعت — ' + (ov.code || ''));
assert.strictEqual(r2(ov.insurance_reserved), 10000, 'بتجاوز ١٠٪: التأمين ١٠٬٠٠٠ — الفعلي ' + ov.insurance_reserved);
assert.strictEqual(r2(ov.owner_net), 80000, 'والمالك ما اتحركش (٨٠٬٠٠٠) — الفعلي ' + ov.owner_net);
assert.strictEqual(r2(ov.dizel_take), 11400, 'والفرق (٣٬٠٠٠) راح نصيب ديزل = ١١٬٤٠٠ — الفعلي ' + ov.dizel_take);
assert.strictEqual(r2(ov.pre_vat), r2(d.pre_vat), 'وسعر العميل قبل الضريبة ما اتغيّرش — الفعلي ' + ov.pre_vat);
// والنقلة التانية (من غير تجاوز) مااتأثرتش
const d2 = PL.splitPrice(C, 'single', S, 0, null, { operation: 'OP-OWN2', passThrough: FEE });
assert.strictEqual(r2(d2.insurance_reserved), 13000, 'نقلة تانية من غير تجاوز: التأمين ١٣٬٠٠٠ — الفعلي ' + d2.insurance_reserved);

// تأمين ٩٥٪ ⇒ نصيب ديزل بالسالب ⇒ مرفوض صريح
const bad = PL.splitPrice(C, 'single', S, 0, { insurance_reserve_pct: 0.95 }, { operation: 'OP-BAD', passThrough: FEE });
assert.strictEqual(bad.ok, false, '٩٥٪ تأمين ⇒ مرفوض');
assert.strictEqual(bad.code, 'DIESEL_NEGATIVE', 'كود الرفض DIESEL_NEGATIVE (نصيب ديزل بالسالب) — الفعلي ' + bad.code);

// الافتراضيات من ratedefaults (مفيش نسبة مكتوبة في الكود)
assert.strictEqual(+RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'افتراضي التأمين ١٣٪');
assert.strictEqual(+RD.DEFAULT_COMM_PCT, 0.08, 'افتراضي عمولة ديزل ٨٪ (قرار محمد: ١٠٣ / ٨٠ / ٨ / ٢ / ١٣ / ٣)');

console.log('OWNER-NET-20 PASS ' + JSON.stringify({ owner: r2(d.owner_net), ins: r2(d.insurance_reserved), agent: r2(d.agent), diesel: r2(d.dizel_take), override_ins: r2(ov.insurance_reserved), rejected: bad.code }));
H.done();
