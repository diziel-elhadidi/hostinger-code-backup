'use strict';
// ============================================================================
// test/uj-deliver-gate.test.js — سيناريو ٤: البضاعة ماتتسلمش والحساب مفتوح
//
// قرار محمد ٢٢ ديسمبر ٢٠٢٦ (نقلات الإثبات، سيناريو ٤):
//   «فرد مادفعش الباقي عند التفريغ: البضاعة ماتتسلمش لحد ما الحساب يتقفل».
// قبل: مرحلة ١٣ (تم التسليم) مالهاش أي بوابة — التسليم عدّى ٢٠٠ والباقي لسه مستحق.
// بعد: بوابة على التسليم. والشركة بشروط آجل مابتتقفلش — الآجل معلومة مش منع (سيناريو ٥).
//   node test/uj-deliver-gate.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let DG = null; try { DG = require('../delivergate'); } catch (e) { DG = null; }
ok(!!DG, 'موديول delivergate موجود');
if (!DG) { // ---------- ٦) الدليل من المسار الحقيقي مش من فيكستشر بايدنا ----------
// الفيكستشر فوق بيمثل شكل الـcomp. اللي بيحسم إن الشركة الآجلة بتعدي فعلاً هو compute الحقيقي:
// النقلة بتاخد تصنيف العميل (classOf)، والبوابة بتقرا منه. الدليل ده بيتبني بقاعدة حقيقية وصفوف حقيقية.
{
  const H = require('./_evharness').boot('dgate');
  const D = H.D; const K = require(path.join(ROOT, 'compute'));
  const now = D.now();
  const mkReal = (pcode, ptype, taxClass, ocode, offer, terms) => {
    H.ins('parties', { code: pcode, type: ptype, tax_class: taxClass, name: pcode, status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
    H.ins('offers', { code: offer, date: '2026-12-01', client: pcode, from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: terms, approval: 'معتمد', created_at: now });
    H.ins('operations', { code: ocode, offer, status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', on_time: 'نعم', truck: 'TR-D1', tons: 20, qty_plan: 1, c_rate: 10000, c_calc: 'بالنقلة (مبلغ مقطوع)', c_cur: 'جنيه', s_cur: 'جنيه', approval: 'معتمد', is_test: 0, created_at: now });
  };
  mkReal('CL-D1', 'شركة', null, 'OP-D1', 'OF-D1', 'credit30');
  mkReal('CL-D2', 'عميل باطن', null, 'OP-D2', 'OF-D2', 'credit30');
  mkReal('CL-D3', 'عميل مباشر', 'فرد', 'OP-D3', 'OF-D3', 'credit30');
  D.bump();
  const comp2 = K.computeAll();
  const zero = { comp: comp2, paidFor: () => ({ collected: 0 }) };
  const r1 = DG.check('OP-D1', comp2, zero), r2 = DG.check('OP-D2', comp2, zero), r3 = DG.check('OP-D3', comp2, zero);
  ok(comp2.maps.ops.get('OP-D1').c_class === 'شركة', '(٦) النقلة الحقيقية بتاخد تصنيف العميل من compute', comp2.maps.ops.get('OP-D1').c_class);
  ok(r1.ok === true && r1.why === 'CREDIT_TERMS', '(٦) شركة آجلة ومتحصّل صفر → التسليم يعدي (من compute الحقيقي)', { ok: r1.ok, why: r1.why });
  ok(r2.ok === false && r2.why === 'BALANCE_OPEN', '(٦) مقاول آجل ومتحصّل صفر → مقفول (الآجل مش سياسة ائتمان)', { ok: r2.ok, why: r2.why });
  ok(r3.ok === false && r3.why === 'BALANCE_OPEN', '(٦) فرد آجل ومتحصّل صفر → مقفول', { ok: r3.ok, why: r3.why });
}

console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// c_class هو اللي compute بيحطه على كل نقلة (compute.js:382: o.c_class || classOf(العميل)) — من غيره
// الفيكستشر مش شبه الواقع، والبوابة بتشوف فئة فاضية فتقفل. الفئات هنا زي اللي classOf بيرجّعها.
const mk = (code, price, terms, status, cls) => ({ code, offer: 'OF-' + code.slice(-1), client_price: price, cinv: price, status: status || 'تم التسليم', c_cur: 'جنيه', c_class: cls || 'شركة' });
const OFFS = new Map([
  ['OF-A', { code: 'OF-A', pay_terms: 'on_delivery' }],
  ['OF-B', { code: 'OF-B', pay_terms: 'credit30' }],
  ['OF-C', { code: 'OF-C', pay_terms: 'on_delivery' }],
  ['OF-D', { code: 'OF-D', pay_terms: 'on_delivery' }],
  ['OF-E', { code: 'OF-E', pay_terms: 'on_delivery' }],
  ['OF-F', { code: 'OF-F', pay_terms: '' }]
]);
const comp = { maps: { off: OFFS, ops: new Map([
  ['OP-A', mk('OP-A', 10000, 'on_delivery', null, 'فرد')],
  ['OP-B', mk('OP-B', 10000, 'credit30', null, 'شركة')],
  ['OP-C', mk('OP-C', 10000, 'immediate', null, 'فرد')],
  ['OP-D', mk('OP-D', 0, 'on_delivery')],
  ['OP-E', mk('OP-E', 10000, 'on_delivery', 'ملغاة')],
  ['OP-F', mk('OP-F', 10000, '')]
]) } };
const paidMap = { 'OP-A': 4000, 'OP-B': 0, 'OP-C': 10000, 'OP-D': 0, 'OP-E': 0, 'OP-F': 3000 };
const deps = { comp, paidFor: (c, code) => ({ collected: paidMap[code] || 0 }) };
const chk = (code) => DG.check(code, comp, deps);

// ---------- ١) سيناريو ٤: الباقي مستحق → ممنوع ----------
const a = chk('OP-A');
ok(a.ok === false && a.why === 'BALANCE_OPEN', 'سيناريو ٤: فرد دفع ٤٠٠٠ من ١٠٠٠٠ → التسليم ممنوع');
ok(a.due === 10000 && a.collected === 4000 && a.missing === 6000, 'الفرق محسوب بالظبط: ١٠٠٠٠ − ٤٠٠٠ = ٦٠٠٠');
ok(typeof a.message === 'string' && a.message.length > 30, 'الرسالة بتشرح المبلغ الناقص للموظف');
ok(chk('OP-C').ok === true, 'فوري ودافع كامل → التسليم يعدي');
ok(chk('OP-F').ok === false && chk('OP-F').why === 'BALANCE_OPEN', 'شرط دفع فاضي + دفع جزئي → ممنوع (مش بيتعامل كآجل)');

// ---------- ٢) سيناريو ٥: الآجل معلومة مش منع ----------
const b = chk('OP-B');
ok(b.ok === true && b.why === 'CREDIT_TERMS', 'سيناريو ٥: شركة آجل (credit30 من العرض) ومتحصّل صفر → التسليم يعدي');
ok(b.terms === 'credit30', 'الشروط اتقرأت من العرض مش من النقلة (النقلة مالهاش عمود pay_terms)');

// ---------- ٣) «مش عارف» ----------
ok(chk('OP-X').ok === false && chk('OP-X').why === 'NO_OP', 'نقلة مش مقروءة → مقفول');
ok(chk('OP-E').ok === false && chk('OP-E').why === 'CANCELED', 'نقلة ملغاة → مقفول');
ok(chk('OP-D').why === 'NO_PRICE', 'نقلة من غير سعر → مفيش مبلغ نقفله (معلومة)');
ok(DG.check('OP-A', comp, { comp, paidFor: () => null }).ok === false, 'المتحصّل مش معروف → مقفول');

// ---------- ٤) الوضع والاستثناء ----------
ok(DG.DEF_MODE === 'block', 'الوضع الافتراضي block — مفيش تسليم والحساب مفتوح');
ok(DG.KEY === 'deliver_pay_gate_mode', 'المفتاح deliver_pay_gate_mode (يتقفل صريح من الإعدادات)');

// ---------- ٥) الربط على مرحلة ١٣ ----------
const ST = fs.readFileSync(path.join(ROOT, 'stages.js'), 'utf8');
ok(/if \(st === 13\) require\('\.\/delivergate'\)\.guard\(o\.code, u, b\)/.test(ST), 'stages.js: مرحلة ١٣ (تم التسليم) بقت على البوابة');
ok(/DELIVER-GATE/.test(ST), 'stages.js: التعليق بيسّمى البند والسيناريو');

// ---------- ٦) الدليل من المسار الحقيقي مش من فيكستشر بايدنا ----------
// الفيكستشر فوق بيمثل شكل الـcomp. اللي بيحسم إن الشركة الآجلة بتعدي فعلاً هو compute الحقيقي:
// النقلة بتاخد تصنيف العميل (classOf)، والبوابة بتقرا منه. الدليل ده بيتبني بقاعدة حقيقية وصفوف حقيقية.
{
  const H = require('./_evharness').boot('dgate');
  const D = H.D; const K = require(path.join(ROOT, 'compute'));
  const now = D.now();
  const mkReal = (pcode, ptype, taxClass, ocode, offer, terms) => {
    H.ins('parties', { code: pcode, type: ptype, tax_class: taxClass, name: pcode, status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
    H.ins('offers', { code: offer, date: '2026-12-01', client: pcode, from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: terms, approval: 'معتمد', created_at: now });
    H.ins('operations', { code: ocode, offer, status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', on_time: 'نعم', truck: 'TR-D1', tons: 20, qty_plan: 1, c_rate: 10000, c_calc: 'بالنقلة (مبلغ مقطوع)', c_cur: 'جنيه', s_cur: 'جنيه', approval: 'معتمد', is_test: 0, created_at: now });
  };
  mkReal('CL-D1', 'شركة', null, 'OP-D1', 'OF-D1', 'credit30');
  mkReal('CL-D2', 'عميل باطن', null, 'OP-D2', 'OF-D2', 'credit30');
  mkReal('CL-D3', 'عميل مباشر', 'فرد', 'OP-D3', 'OF-D3', 'credit30');
  D.bump();
  const comp2 = K.computeAll();
  const zero = { comp: comp2, paidFor: () => ({ collected: 0 }) };
  const r1 = DG.check('OP-D1', comp2, zero), r2 = DG.check('OP-D2', comp2, zero), r3 = DG.check('OP-D3', comp2, zero);
  ok(comp2.maps.ops.get('OP-D1').c_class === 'شركة', '(٦) النقلة الحقيقية بتاخد تصنيف العميل من compute', comp2.maps.ops.get('OP-D1').c_class);
  ok(r1.ok === true && r1.why === 'CREDIT_TERMS', '(٦) شركة آجلة ومتحصّل صفر → التسليم يعدي (من compute الحقيقي)', { ok: r1.ok, why: r1.why });
  ok(r2.ok === false && r2.why === 'BALANCE_OPEN', '(٦) مقاول آجل ومتحصّل صفر → مقفول (الآجل مش سياسة ائتمان)', { ok: r2.ok, why: r2.why });
  ok(r3.ok === false && r3.why === 'BALANCE_OPEN', '(٦) فرد آجل ومتحصّل صفر → مقفول', { ok: r3.ok, why: r3.why });
}

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
