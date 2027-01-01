'use strict';
// ============================================================================
// test/currency-mismatch-rejects.test.js — CURRENCY_MISMATCH (قرار محمد ١ يناير ٢٠٢٧)
//   البند: نقلة بعملتين (عملة حساب العميل ≠ عملة حساب المالك) تترفض برسالة واضحة
//   لحد ما العملة تتوحّد. **مفيش تحويل تلقائي** — سعر الصرف مش موجود في أي مصدر عندنا.
//   قبل الإصلاح: الشجرة كلها مالهاش ذكر CURRENCY_MISMATCH غير في salesquotes.js:235 (بنود عرض
//   السعر)، والتوزيع نفسه كان بيحسب برقم واحد كأن العملتين حاجة واحدة.
//   node test/currency-mismatch-rejects.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('curmis');
const D = H.D, ins = H.ins;
const PL = require(path.join(__dirname, '..', 'pricelayer'));
const TS = require(path.join(__dirname, '..', 'tripsplit'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const now = D.now();
ins('parties', { code: 'CL-CUR', type: 'عميل مباشر', name: 'عميل عملتين', status: 'نشط', approval: 'معتمد', created_at: now });
// عملة العميل وعملة المالك مسجّلتين على الطلب (offers.currency / offers.s_currency) والنقلة بتشاور عليه
const mk = (code, cur, scur) => {
  ins('offers', { code: 'OF-' + code, client: 'CL-CUR', date: '2026-12-28', status: 'مؤكد', from_place: 'أ', to_place: 'ب', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', price: 10000, currency: cur, s_currency: scur, created_at: now });
  ins('operations', { code: code, offer: 'OF-' + code, status: 'تحت التشغيل', start_date: '2026-12-28', client: 'CL-CUR', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', c_rate: 10000, s_rate: 8000, client_price: 10000, supplier_price: 8000, created_at: now });
};
mk('OP-CUR-MIX', 'EGP', 'USD');   // عملتين
mk('OP-CUR-SAME', 'EGP', 'EGP');  // عملة واحدة
mk('OP-CUR-ONE', 'EGP', null);    // عملة العميل بس
D.bump();

const price = 10000, cost = 8000;
const splitOfOp = (code) => PL.splitPrice(price, 'single', cost, 0, null, { operation: code });

// ١) عملتين ⇒ رفض صريح بكود CURRENCY_MISMATCH
const a = splitOfOp('OP-CUR-MIX');
ok(!!a && a.ok === false && a.code === 'CURRENCY_MISMATCH', '١) نقلة EGP/USD ⇒ ok:false وكود CURRENCY_MISMATCH', a && { ok: a.ok, code: a.code });
ok(String(a.message || '').indexOf('عملة العميل مختلفة عن عملة المورد — وحّد العملة قبل اتفاق السعر') === 0, '٢) الرسالة بالنص المطلوب بالحرف', a && a.message);
ok(!!a && String(a.message || '').indexOf('EGP') >= 0 && String(a.message || '').indexOf('USD') >= 0, '٣) وبتسمّي العملتين في آخرها للتشخيص', a && a.message);
ok(!!a && a.invoice === undefined && a.cost_budget === undefined, '٤) مفيش تحويل تلقائي — مفيش رقم فاتورة ولا نصيب في نتيجة الرفض', a && Object.keys(a));

// ٥) نفس المسار اللي الشاشة بتستخدمه (tripsplit.splitOf) بيرجّع نفس الرفض
const b = TS.splitOf({ code: 'OP-CUR-MIX', client_price: price, supplier_price: cost, ins_price: 0 });
ok(!!b && b.ok === false && b.code === 'CURRENCY_MISMATCH', '٥) شاشة التوزيع بترفض بنفس الكود', b && { ok: b.ok, code: b.code });

// ٥ب) الحارس في splitOf نفسها بيمسك قبل أي فحص تاني (حتى لو النقلة لسه مالهاش سعر محسوب)
const b2 = TS.splitOf({ code: 'OP-CUR-MIX', client_price: 0, supplier_price: 0 });
ok(!!b2 && b2.ok === false && b2.code === 'CURRENCY_MISMATCH', '٥ب) splitOf بترفض العملتين قبل فحص السعر', b2 && { ok: b2.ok, code: b2.code });

// ٥ج) الحارس من مصدر واحد (pricelayer.currencyConflict) — نفس الكود ونفس الرسالة
const cf = PL.currencyConflict('OP-CUR-MIX');
ok(!!cf && cf.code === 'CURRENCY_MISMATCH' && String(cf.message || '').indexOf('عملة العميل مختلفة عن عملة المورد') === 0, '٥ج) pricelayer.currencyConflict نفس الرسالة ونفس الكود', cf && cf.code);

// ٦) عملة واحدة ⇒ بيعدّي وبنفس أرقام الموديل المعتمد (العميل ١٠٣٪)
const c = splitOfOp('OP-CUR-SAME');
ok(!!c && c.ok === true, '٦) عملة واحدة ⇒ التوزيع بيعدّي', c && { ok: c.ok, code: c.code });
ok(!!c && c.invoice === 10300, '٧) والعميل ١٠٣٪ = ١٠٣٠٠ (مفيش تغيير في الموديل)', c && c.invoice);
ok(!!c && c.cost_budget === 8000, '٨) ونصيب العربية ٨٠٠٠ زي ما هو', c && c.cost_budget);

// ٩) عملة العميل بس (المالك مفيش عملة مسجّلة) ⇒ بيعدّي — الشرط عملتين مسجلتين ومختلفتين
const d2 = splitOfOp('OP-CUR-ONE');
ok(!!d2 && d2.ok === true, '٩) عملة العميل لوحدها ⇒ بيعدّي', d2 && { ok: d2.ok, code: d2.code });

// ١٠) من غير نقلة أصلًا ⇒ السلوك القديم ما اتغيّرش
const e = PL.splitPrice(price, 'single', cost, 0, null, {});
ok(!!e && e.ok === true, '١٠) من غير كود نقلة ⇒ بيعدّي زي الأول', e && { ok: e.ok, code: e.code });

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
try { H.done(null, { pass: pass, fail: fail }); } catch (err) { }
process.exit(fail ? 1 : 0);
