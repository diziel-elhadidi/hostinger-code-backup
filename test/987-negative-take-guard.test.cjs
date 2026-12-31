// 987 NEGATIVE-TAKE-CONTRACT-BYPASS — نصيب ديزل سالب ماكانش بيتوقف.
//   pricelayer.splitPrice كان بيحسب dizel_take بلا حارس، فالنقلة اللي سعر عميلها أقل من تكلفتها
//   بتكمّل بتحذير «٨٪» بس. المطلوب: سالب ⇒ مرفوض بكود DIESEL_TAKE_NEGATIVE (مش تحذير).
//   الحارس في مكان واحد بعد كل الفروع (عقد / نقلة بسعر مورد / نقلة بلا سعر مورد) وقبل بناء الفاتورة.
const H = require('./_evharness').boot('987-negative-take');
const D = H.D, PL = require('../pricelayer'), TS = require('../tripsplit');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const ok = H.ok;

// ١) العقد: رقم العقد ٩٥٬٠٠٠ وتكلفة المورد ١٠٠٬٠٠٠ ⇒ النصيب سالب ⇒ مرفوض
const bad = PL.splitPrice(95000, 'contract', 100000, 0);
ok(bad && bad.ok === false, 'عقد ٩٥٬٠٠٠ ومورد ١٠٠٬٠٠٠ ⇒ مرفوض (مش تحذير) — الفعلي ok=' + (bad && bad.ok));
ok(bad && bad.code === 'DIESEL_TAKE_NEGATIVE', 'الكود DIESEL_TAKE_NEGATIVE — الفعلي ' + (bad && bad.code));
ok(bad && r2(bad.dizel_take) === -4050, 'النصيب السالب نفسه في الرد (−٤٬٠٥٠) — الفعلي ' + (bad && bad.dizel_take));
ok(bad && /سالب/.test(String(bad.message || '')), 'رسالة سبب واضحة فيها «سالب» — الفعلي ' + (bad && bad.message));

// ٢) عقد ١٠١٬٠٠٠ ومورد ١٠٠٬٠٠٠ ⇒ يعدّي والنصيب موجب
const good = PL.splitPrice(101000, 'contract', 100000, 0);
ok(good && good.ok === true, 'عقد ١٠١٬٠٠٠ ⇒ بيعدّي — الفعلي ok=' + (good && good.ok) + ' code=' + (good && good.code));
ok(good && r2(good.dizel_take) === 2010, 'النصيب الموجب ٢٬٠١٠ — الفعلي ' + (good && good.dizel_take));

// ٣) النموذج ماتغيّرش: النقلة الفردية بنفس الأرقام لسه بتعدّي (النصيب موجب ٢٬٨٥٠)
const single = PL.splitPrice(95000, 'single', 100000, 0);
ok(single && single.ok === true, 'نقلة فردية ٩٥٬٠٠٠/١٠٠٬٠٠٠ لسه بتعدّي (نصيب موجب) — الفعلي ok=' + (single && single.ok));
ok(single && r2(single.dizel_take) === 2850, 'نصيب النقلة الفردية ٢٬٨٥٠ زي ما هو — الفعلي ' + (single && single.dizel_take));
const ref = PL.splitPrice(61500, 'single', 49500, 0);
ok(ref && ref.ok === true && r2(ref.dizel_take) === 16320, 'المرجع ٦١٥٠٠/٤٩٥٠٠ ما اتغيّرش: ديزل ١٦٬٣٢٠ — الفعلي ' + (ref && ref.dizel_take));

// ٤) مسار الشاشة/التقسيم بيرفض كمان (مش الحساب بس): linesFor بيرمي 400 بالسبب
H.ins('parties', { code: 'CL-987', name: 'عميل ٩٨٧', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100987' });
H.ins('offers', { code: 'OF-987', client: 'CL-987', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 95000, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
H.ins('operations', { code: 'OP-987', offer: 'OF-987', client: 'CL-987', supplier: 'SP-1', status: 'جاري التنفيذ', approval: 'معتمد', c_rate: 95000, qty: 1, s_rate: 105000, calc: 'بالنقلة (مبلغ مقطوع)', c_vat: 'نعم' });
if (D.bump) D.bump();
let threw = null;
try { TS.linesFor('OP-987'); } catch (e) { threw = e; }
ok(!!threw, 'شاشة التقسيم بترفض النقلة الخاسرة (linesFor بيرمي) — الفعلي ' + (threw ? threw.code || threw.message : 'عدّت'));
ok(threw && (threw.status === 400), 'الرفض 400 — الفعلي ' + (threw && threw.status));

console.log('987 NEGATIVE-TAKE ' + JSON.stringify({
  contract_95000_100000: { ok: bad && bad.ok, code: bad && bad.code, diesel: bad && bad.dizel_take },
  contract_101000_100000: { ok: good && good.ok, diesel: good && good.dizel_take },
  single_95000_100000: { ok: single && single.ok, diesel: single && single.dizel_take },
  screen_400: threw ? threw.status : null
}));
H.done();
