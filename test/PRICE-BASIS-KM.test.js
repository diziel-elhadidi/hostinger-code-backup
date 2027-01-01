'use strict';
// PRICE-BASIS-REJECTED-1222 + PRICE-JUMBO-PER-KM — أساس سعر المسافة = (سعر الطن × الحمولة) ÷ المسافة
// قرار محمد ١ يناير ٢٠٢٧: الـ٣٨٫٦ ج/كم الثابت يتشال · الأرضية ٢٬٧٠٠ تفضل · الجامبو على نفس القاعدة.
// الكود: pricing.js kmBasis() + KM_FLOOR
const path = require('node:path'); const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('kmbasis');
let pass = 0, fail = 0; const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const P = require(path.join(ROOT, 'pricing.js'));

// ١) المثال اللي محمد حدده: ٣٠٠ كم · ٤٠ طن · ٧٠٠ ج/طن ⇒ ٩٣ ج/كم و٢٨٬٠٠٠ إجمالي
{ const a = P.kmBasis({ km: 300, tons: 40, per_ton: 700 });
  ok(a.total === 28000, '١) ٣٠٠ كم × ٤٠ طن × ٧٠٠ = ٢٨٬٠٠٠', a.total);
  ok(Math.round(a.per_km) === 93, '٢) سعر الكيلومتر = ٩٣ ج (٢٨٬٠٠٠ ÷ ٣٠٠)', a.per_km);
  ok(a.floored === false, '٣) فوق الأرضية — مفيش رفع', a.floored); }

// ٢) نقلة قصيرة تحت الأرضية ⇒ ٢٬٧٠٠
{ const b = P.kmBasis({ km: 20, tons: 1, per_ton: 700 });
  ok(b.raw === 700, '٤) الحساب الخام = ٧٠٠ (٢٠ كم × ١ طن)', b.raw);
  ok(b.total === 2700, '٥) تحت الأرضية ⇒ ٢٬٧٠٠', b.total);
  ok(b.floored === true, '٦) والنتيجة بتقول إنها مرفوعة للأرضية', b.floored);
  ok(b.per_km === 135, '٧) سعر الكيلومتر بعد الأرضية = ١٣٥ (٢٬٧٠٠ ÷ ٢٠)', b.per_km); }

// ٣) الأرضية قابلة للتعديل من الإعدادات ومش مربوطة بالكود
{ const c = P.kmBasis({ km: 20, tons: 1, per_ton: 700, floor: 1000 });
  ok(c.total === 1000, '٨) أرضية ١٠٠٠ ⇒ السعر ١٠٠٠ مش ٢٬٧٠٠', c.total);
  ok(P.KM_FLOOR === 2700, '٩) الافتراضي ٢٬٧٠٠ زي قرار محمد', P.KM_FLOOR); }

// ٤) الجامبو على نفس القاعدة — النوع/الطول بيغيّروا سعر الطن والحمولة مش المعادلة
{ const j6 = P.kmBasis({ km: 300, tons: 10, per_ton: 900, truck_type: 'جامبو ٦ متر' });
  const j4 = P.kmBasis({ km: 300, tons: 6, per_ton: 900, truck_type: 'جامبو ٤ متر' });
  ok(j6.total === 9000 && j4.total === 5400, '١٠) الجامبو: ٦ متر ٩٬٠٠٠ · ٤ متر ٥٬٤٠٠', { j6: j6.total, j4: j4.total });
  ok(Math.round(j6.per_km) === 30 && Math.round(j4.per_km) === 18, '١١) سعر الكيلومتر بيتحسب لكل نوع', { j6: j6.per_km, j4: j4.per_km });
  ok(j6.truck_type === 'جامبو ٦ متر', '١٢) النوع محفوظ في النتيجة', j6.truck_type); }

// ٥) الأساس الثابت ٣٨٫٦ ج/كم مابقاش موجود — ولا في المعادلة ولا في الكود
{ const src = require('node:fs').readFileSync(path.join(ROOT, 'pricing.js'), 'utf8');
  const code = src.split('\n').map((x) => x.replace(/\/\/.*$/, '')).join('\n');   // من غير التعليقات
  ok(!/38\.6/.test(code), '١٣) مفيش ٣٨٫٦ ج/كم كرقم ثابت في الكود (القيمة بتيجي من الإعدادات)', null);
  const a = P.kmBasis({ km: 150, tons: 30, per_ton: 700 });
  ok(a.total === 21000, '١٤) ١٥٠ كم × ٣٠ طن = ٢١٬٠٠٠ (مش ٥٬٧٩٠ بتاع الأساس القديم)', a.total); }

// ٦) سعر الكيلومتر لكل نوع عربية (settings.pricing.km_by_truck) — قرار محمد: لكل نوع سعره
{ const R = { 'جامبو جاف': 38.6, 'تريلا مسطح': 93 };
  const j = P.kmBasis({ km: 300, truck_type: 'جامبو جاف', rates: R });
  ok(j.total === 11580, '١٦) جامبو جاف ٣٠٠ كم × ٣٨٫٦ = ١١٬٥٨٠', j.total);
  ok(j.basis === 'km_by_truck' && j.rate === 38.6, '١٧) الأساس «سعر النوع» مش المعادلة', { b: j.basis, r: j.rate });
  const t = P.kmBasis({ km: 300, truck_type: 'تريلا مسطح', rates: R });
  ok(t.total === 27900, '١٨) تريلا مسطح ٣٠٠ كم × ٩٣ = ٢٧٬٩٠٠', t.total);
  const f = P.kmBasis({ km: 300, truck_type: 'نوع مالوش سعر', tons: 40, per_ton: 700, rates: R });
  ok(f.basis === 'formula' && f.total === 28000, '١٩) نوع بلا سعر ⇒ المعادلة (سعر الطن × الحمولة)', { b: f.basis, t: f.total });
  const fl = P.kmBasis({ km: 50, truck_type: 'جامبو جاف', rates: R });
  ok(fl.total === 2700 && fl.floored, '٢٠) تحت الأرضية ⇒ ٢٬٧٠٠ حتى مع سعر نوع', fl.total); }

// ٧) معامل سعر الكيلومتر (settings.pricing.km_factor) — السعر = سعر النوع × المعامل
{ const R = { 'جامبو جاف': 38.6, 'تريلا مسطح': 93 };
  const a = P.kmBasis({ km: 300, truck_type: 'تريلا مسطح', rates: R, factor: 1.1 });
  ok(a.eff_rate === 102.3, '٢١) معامل ١٫١ على تريلا مسطح ⇒ ١٠٢٫٣ ج/كم', a.eff_rate);
  ok(a.total === 30690, '٢٢) والإجمالي ٣٠٬٦٩٠ (١٠٢٫٣ × ٣٠٠)', a.total);
  const b = P.kmBasis({ km: 300, truck_type: 'تريلا مسطح', rates: R, factor: 1 });
  ok(b.eff_rate === 93 && b.total === 27900, '٢٣) معامل ١ ⇒ زي ما هو (٩٣ و٢٧٬٩٠٠)', { r: b.eff_rate, t: b.total });
  const c = P.kmBasis({ km: 50, truck_type: 'جامبو جاف', rates: R, factor: 1.1 });
  ok(c.raw === 2123 && c.total === 2700 && c.floored, '٢٤) الأرضية بتتطبق بعد المعامل (٢٬١٢٣ ⇒ ٢٬٧٠٠)', { raw: c.raw, t: c.total });
  const d = P.kmBasis({ km: 300, truck_type: 'تريلا مسطح', rates: R });
  ok(d.factor === 1, '٢٥) من غير معامل = ١ (مش صفر)', d.factor); }

// ٨) المدخلات الغلط بتترفض برسالة مش برقم مخترع
{ let th = null; try { P.kmBasis({ km: 0, tons: 10, per_ton: 700 }); } catch (e) { th = e; }
  ok(!!th, '١٥) مسافة صفر بتترفض', th ? String(th.message || th).slice(0, 60) : null); }

console.log('RESULT PRICE-BASIS-KM pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
