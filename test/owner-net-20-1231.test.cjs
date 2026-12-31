// OWNER-NET-20 — كان بيثبت قرار ٣١ ديسمبر الصبح (318119615 · 318126418): «سعر العربية المسجّل = إجمالي،
//   والمالك بياخد السعر − ٢٠٪». القرار ده **اتلغى** بقرار محمد 322853570 (موديل ١٠٣) بعدها بساعة.
//
//   تغيير الأرقام في الملف ده (موديل ١٠٣ · e4fc0ca4 · a711e2a4):
//     القديم (OWNER-NET-80): مالك ٨٠٬٠٠٠ (١٠٠٬٠٠٠ − ٢٠٪) · تأمين ١٣٬٠٠٠ · وكيل ٢٬٠٠٠ · إداري ٣٬٤٥٠ · ديزل ٢٣٬٤٥٠
//     الجديد (موديل ١٠٣):    مالك ١٠٠٬٠٠٠ (سعره المسجّل) · تأمين ١٦٬٢٥٠ · وكيل ٢٬٥٠٠ · إداري ٣٬٧٥٠ · ديزل ٦٬٢٥٠
//     السبب: المالك بياخد سعره بالظبط، والأنصبة نسبة من الأساس B = المالك ÷ ٠٫٨٠، والإداري جوّه نصيب ديزل.
//   سعر العميل اتغيّر من ١١٥٬٠٠٠ لـ١٢٨٬٧٥٠ لأن ١١٥٬٠٠٠ أقل من سعر الموديل ⇒ بقى مرفوض (DIESEL_NEGATIVE).
const H = require('./_evharness').boot('owner-net-20');
const D = H.D, PL = require('../pricelayer'), RD = require('../ratedefaults');
const assert = require('assert');
// عدّاد فحوص (أمر main): الحاجز بيرفض «صفر فحوص» كدليل غير صالح — كل نداء assert بيتحسب.
let _checks = 0;
{ const _se = assert.strictEqual.bind(assert); assert.strictEqual = function (a, b, m) { _checks++; return _se(a, b, m); }; }
{ const _ok = assert.ok.bind(assert); assert.ok = function (v, m) { _checks++; return _ok(v, m); }; }
const r2 = (x) => Math.round(x * 100) / 100;
try { D.setSetting('insurance_premium', 'on'); D.bump(); } catch (e) { }
const PRICE = 128750, SUP = 100000;   // مالك ١٠٠٬٠٠٠ × ١٫٢٨٧٥ = ١٢٨٬٧٥٠

const d = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OWN' });
assert.ok(d.ok, 'القسمة رجعت');
assert.strictEqual(r2(d.owner_net), 100000, 'المالك بياخد سعره المسجّل ١٠٠٬٠٠٠ — الفعلي ' + d.owner_net);
assert.strictEqual(r2(d.cost_budget), 100000, 'نصيب المالك في القسمة ١٠٠٬٠٠٠ — الفعلي ' + d.cost_budget);
assert.strictEqual(r2(d.insurance_reserved), 16250, 'التأمين ١٣٪ × الأساس ١٢٥٬٠٠٠ = ١٦٬٢٥٠ — الفعلي ' + d.insurance_reserved);
assert.strictEqual(r2(d.agent), 2500, 'الوكيل ٢٪ × الأساس = ٢٬٥٠٠ — الفعلي ' + d.agent);
assert.strictEqual(r2(d.admin), 3750, 'الإداري ٣٪ × الأساس = ٣٬٧٥٠ (جوّه نصيب ديزل) — الفعلي ' + d.admin);
assert.strictEqual(r2(d.dizel_take), 6250, 'ديزل الصافية = ١٢٨٬٧٥٠ − ١٠٠٬٠٠٠ − ١٦٬٢٥٠ − ٢٬٥٠٠ − ٣٬٧٥٠ = ٦٬٢٥٠ — الفعلي ' + d.dizel_take);
assert.strictEqual(r2(r2(r2(r2(d.owner_net + d.insurance_reserved) + d.agent) + d.dizel_take) + d.admin), r2(PRICE), 'الهوية: المالك + التأمين + الوكيل + ديزل + الإداري = سعر العميل');

// تجاوز لنقلة واحدة: تأمين ١٠٪ بدل ١٣٪ ⇒ التأمين ١٢٬٥٠٠ والباقي لديزل
const ov = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OVR', insurancePct: 0.10 });
assert.strictEqual(r2(ov.owner_net), 100000, 'بتجاوز ١٠٪: المالك زي ما هو ١٠٠٬٠٠٠ — الفعلي ' + ov.owner_net);
assert.strictEqual(r2(ov.insurance_reserved), 12500, 'وبتجاوز ١٠٪: التأمين ١٢٬٥٠٠ — الفعلي ' + ov.insurance_reserved);
assert.strictEqual(r2(ov.dizel_take), 10000, 'والفرق راح لديزل (١٠٬٠٠٠) — الفعلي ' + ov.dizel_take);
// والنقلة التانية (من غير تجاوز) مااتأثرتش
const d2 = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OWN2' });
assert.strictEqual(r2(d2.owner_net), 100000, 'نقلة تانية من غير تجاوز: المالك ١٠٠٬٠٠٠ — الفعلي ' + d2.owner_net);
assert.strictEqual(r2(d2.insurance_reserved), 16250, 'ونفس التأمين الافتراضي ١٦٬٢٥٠');

// تجاوز نسبة تأمين ٩٥٪ ⇒ نصيب ديزل بالسالب ⇒ رفض (قاعدة «ديزل ماتدفعش من جيبها»)
const bad = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-BAD', insurancePct: 0.95 });
assert.strictEqual(bad.ok, false, '٩٥٪ تأمين ⇒ مرفوض');
// الرفض بييجي من حارس pricelayer (مجموع العمولة + التأمين ≥ ١٠٠٪) قبل ما يوصل للمحرك — كود OWNER_CUT_OVER_100.
assert.strictEqual(bad.code, 'OWNER_CUT_OVER_100', 'كود الرفض OWNER_CUT_OVER_100 — الفعلي ' + bad.code);

// الافتراضيات من الإعدادات
assert.strictEqual(+RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'افتراضي التأمين ١٣٪');
assert.strictEqual(+RD.DEFAULT_TRUCK_PCT, 0.80, 'افتراضي نسبة المالك ٨٠٪');

console.log('OWNER-NET-20 PASS ' + JSON.stringify({ owner: r2(d.owner_net), ins: r2(d.insurance_reserved), diesel: r2(d.dizel_take), override_ins: r2(ov.insurance_reserved), reject: bad.code }));
H.done(null, { pass: _checks });
